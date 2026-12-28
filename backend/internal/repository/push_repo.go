package repository

import (
	"context"

	"github.com/jmoiron/sqlx"
)

// PushRepository remembers which devices asked to be told about new chapters.
type PushRepository struct {
	db *sqlx.DB
}

func NewPushRepository(db *sqlx.DB) *PushRepository {
	return &PushRepository{db: db}
}

// Setting returns a stored value, saving the given one first if there is none. Two
// servers starting together therefore agree on the result.
func (r *PushRepository) Setting(ctx context.Context, key, value string) (string, error) {
	if value != "" {
		if _, err := r.db.ExecContext(ctx,
			"INSERT INTO site_settings (key, value) VALUES ($1, $2) ON CONFLICT DO NOTHING", key, value); err != nil {
			return "", err
		}
	}
	stored := ""
	err := r.db.GetContext(ctx, &stored,
		"SELECT COALESCE((SELECT value FROM site_settings WHERE key = $1), '')", key)
	return stored, err
}

type PushDevice struct {
	Endpoint string `json:"endpoint" db:"endpoint"`
	P256dh   string `json:"p256dh" db:"p256dh"`
	Auth     string `json:"auth" db:"auth"`
	Language string `json:"language" db:"language"`
}

// Save registers a device. If somebody else was signed in on it before, their
// notices stop going there.
func (r *PushRepository) Save(ctx context.Context, userID string, device *PushDevice) error {
	_, err := r.db.ExecContext(ctx, `
		INSERT INTO push_subscriptions (endpoint, user_id, p256dh, auth, language) VALUES ($1, $2, $3, $4, $5)
		ON CONFLICT (endpoint) DO UPDATE SET user_id = $2, p256dh = $3, auth = $4, language = $5`,
		device.Endpoint, userID, device.P256dh, device.Auth, device.Language)
	if err != nil {
		return err
	}
	_, err = r.db.ExecContext(ctx, `
		DELETE FROM push_subscriptions WHERE user_id = $1 AND endpoint NOT IN (
			SELECT endpoint FROM push_subscriptions WHERE user_id = $1 ORDER BY created_at DESC LIMIT 10)`, userID)
	return err
}

func (r *PushRepository) Delete(ctx context.Context, endpoint string) error {
	_, err := r.db.ExecContext(ctx, "DELETE FROM push_subscriptions WHERE endpoint = $1", endpoint)
	return err
}

// PushNotice is one notice for one device.
type PushNotice struct {
	PushDevice
	Type  string `db:"type"`
	Title string `db:"title"`
	Body  string `db:"body"`
	Link  string `db:"link"`
}

// TakePending hands out notices that have not been sent to phones yet, each once.
// Only what a reader asked for is sent: new chapters and new stories they follow.
// Everything else waits quietly under the bell on the site.
func (r *PushRepository) TakePending(ctx context.Context, limit int) ([]PushNotice, error) {
	notices := []PushNotice{}
	err := r.db.SelectContext(ctx, &notices, `
		WITH due AS (
			UPDATE notifications SET pushed_at = NOW() WHERE id IN (
				SELECT id FROM notifications WHERE pushed_at IS NULL ORDER BY created_at LIMIT $1 FOR UPDATE SKIP LOCKED
			) RETURNING user_id, type, title, body, link, is_read, created_at
		)
		SELECT s.endpoint, s.p256dh, s.auth, COALESCE(NULLIF(u.language, ''), s.language) AS language, d.type, d.title, d.body, d.link
		FROM due d JOIN push_subscriptions s ON s.user_id = d.user_id JOIN users u ON u.id = d.user_id
		WHERE d.type IN ('new_chapter', 'new_story') AND NOT d.is_read AND d.created_at > NOW() - INTERVAL '12 hours'`, limit)
	return notices, err
}
