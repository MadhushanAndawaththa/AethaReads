package repository

import (
	"context"
	"slices"

	"github.com/jmoiron/sqlx"
	"github.com/lib/pq"
)

// UsageRepository shows whether each part of the site is worth keeping.
type UsageRepository struct {
	db *sqlx.DB
}

func NewUsageRepository(db *sqlx.DB) *UsageRepository {
	return &UsageRepository{db: db}
}

// What leaves no other trace in the database and so needs counting. Most readers have no
// account, so nobody would know which language they prefer either.
var countedFeatures = []string{
	"listen", "quote", "offline", "translate", "import", "export", "press",
	"language_si", "language_en", "language_ta", "story_language",
}

// Count adds one use. It stores no person and no story.
func (r *UsageRepository) Count(ctx context.Context, feature string) error {
	if !slices.Contains(countedFeatures, feature) {
		return nil
	}
	_, err := r.db.ExecContext(ctx, `
		INSERT INTO feature_use (day, feature, uses) VALUES (`+colomboToday+`, $1, 1)
		ON CONFLICT (day, feature) DO UPDATE SET uses = feature_use.uses + 1`, feature)
	return err
}

// Usage is how often something was used in the last 30 days, and by how many people
// where that is known.
type Usage struct {
	Feature string `json:"feature" db:"feature"`
	Uses    int64  `json:"uses" db:"uses"`
	People  *int64 `json:"people" db:"people"`
}

func (r *UsageRepository) Report(ctx context.Context) ([]Usage, error) {
	usage := []Usage{}
	err := r.db.SelectContext(ctx, &usage, `
		WITH since AS (SELECT NOW() - INTERVAL '30 days' AS at, `+colomboToday+` - 30 AS day)
		SELECT 'reads' AS feature, COALESCE(SUM(views), 0)::bigint AS uses, NULL::bigint AS people FROM novel_daily_views, since WHERE novel_daily_views.day > since.day
		UNION ALL SELECT 'reading_days', COUNT(*), COUNT(DISTINCT user_id) FROM reading_days, since WHERE reading_days.day > since.day
		UNION ALL SELECT 'accounts', COUNT(*), COUNT(*) FROM users, since WHERE created_at > at
		UNION ALL SELECT 'chapters', COUNT(*), COUNT(DISTINCT n.author_id) FROM chapters c JOIN novels n ON n.id = c.novel_id, since WHERE c.status = 'published' AND c.published_at > at
		UNION ALL SELECT kind, COUNT(n.id), COUNT(DISTINCT n.author_id) FROM since CROSS JOIN unnest(ARRAY['web_novel', 'short_story', 'poetry']) kind
			LEFT JOIN novels n ON n.novel_type = kind AND n.first_published_at > at GROUP BY kind
		UNION ALL SELECT 'comments', COUNT(*), COUNT(DISTINCT user_id) FROM comments, since WHERE created_at > at AND deleted_at IS NULL
		UNION ALL SELECT 'ratings', COUNT(*), COUNT(DISTINCT user_id) FROM reviews, since WHERE created_at > at AND deleted_at IS NULL
		UNION ALL SELECT 'hearts', COUNT(*), COUNT(DISTINCT reader) FROM chapter_likes, since WHERE created_at > at
		UNION ALL SELECT 'story_follows', COUNT(*), COUNT(DISTINCT user_id) FROM follows, since WHERE created_at > at
		UNION ALL SELECT 'writer_follows', COUNT(*), COUNT(DISTINCT user_id) FROM author_follows, since WHERE created_at > at
		UNION ALL SELECT 'saves', COUNT(*), COUNT(DISTINCT l.user_id) FROM reading_list_items i JOIN reading_lists l ON l.id = i.list_id, since WHERE i.added_at > at
		UNION ALL SELECT 'own_lists', COUNT(*), COUNT(DISTINCT user_id) FROM reading_lists, since WHERE created_at > at AND name <> ''
		UNION ALL SELECT 'phone_notices', COUNT(*), COUNT(DISTINCT user_id) FROM push_subscriptions, since WHERE created_at > at
		UNION ALL SELECT 'corrections', COUNT(*), COUNT(DISTINCT user_id) FROM corrections, since WHERE created_at > at
		UNION ALL SELECT 'challenge_entries', COUNT(*), COUNT(DISTINCT n.author_id) FROM challenge_entries e JOIN novels n ON n.id = e.novel_id, since WHERE e.created_at > at
		UNION ALL SELECT f.name, COALESCE(SUM(u.uses), 0)::bigint, NULL FROM unnest($1::text[]) f(name)
			LEFT JOIN feature_use u ON u.feature = f.name AND u.day > (SELECT day FROM since) GROUP BY f.name`, pq.Array(countedFeatures))
	return usage, err
}
