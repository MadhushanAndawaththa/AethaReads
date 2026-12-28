package repository

import (
	"context"
	"encoding/json"

	"aetha-backend/internal/models"

	"github.com/google/uuid"
	"github.com/jmoiron/sqlx"
)

type AuditRepository struct {
	db *sqlx.DB
}

func NewAuditRepository(db *sqlx.DB) *AuditRepository {
	return &AuditRepository{db: db}
}

// LogAction also writes down what a story or challenge was called, because it may be
// deleted later. An entry about a report is about what was reported.
func (r *AuditRepository) LogAction(ctx context.Context, actorID *string, action, resourceType string, resourceID *string, details any) error {
	encoded := []byte(`{}`)
	if details != nil {
		if payload, err := json.Marshal(details); err == nil && string(payload) != "null" {
			encoded = payload
		}
	}

	_, err := r.db.ExecContext(ctx, `
		INSERT INTO audit_logs (id, actor_id, action, resource_type, resource_id, details)
		SELECT $1::uuid, $2::uuid, $3, $4, $5::uuid, $6::jsonb || COALESCE(
			(SELECT jsonb_build_object('title', title) FROM novels WHERE id = about),
			(SELECT jsonb_build_object('title', title) FROM challenges WHERE id = about), '{}')
		FROM (SELECT COALESCE(($6::jsonb->>'target_id')::uuid, $5::uuid) AS about) entry`,
		uuid.New().String(), actorID, action, resourceType, resourceID, string(encoded))
	return err
}

// auditEntries names the people and stories behind the ids. An id occurs in one table only.
const auditEntries = `
	FROM audit_logs a
	CROSS JOIN LATERAL (SELECT
		COALESCE(a.details->>'target_type', a.resource_type) AS kind,
		COALESCE((a.details->>'target_id')::uuid, a.resource_id) AS id) about
	LEFT JOIN users actor ON actor.id = a.actor_id
	LEFT JOIN comments co ON co.id = about.id
	LEFT JOIN reviews rv ON rv.id = about.id
	LEFT JOIN chapters c ON c.id = COALESCE(co.chapter_id, about.id)
	LEFT JOIN novels n ON n.id = COALESCE(c.novel_id, rv.novel_id, about.id)
	LEFT JOIN users person ON person.id = CASE
		WHEN co.id IS NOT NULL THEN co.user_id -- nobody, once the account is deleted
		ELSE COALESCE(rv.user_id, n.author_id, about.id) END
	LEFT JOIN challenges ch ON ch.id = about.id
	CROSS JOIN LATERAL (SELECT
		COALESCE(actor.username, '') AS actor,
		COALESCE(person.username, '') AS person,
		COALESCE(n.title, ch.title, a.details->>'title', '') AS title) name
	WHERE (a.action LIKE 'editorial.%' OR a.action LIKE 'moderation.%' AND a.action <> 'moderation.report_created') = $1
		AND ($2 = '' OR CONCAT_WS(' ', name.actor, name.person, name.title, a.details->>'email', a.details->>'before') ILIKE '%' || $2 || '%')`

// List returns what moderators decided or, without decisions, what happened to accounts.
func (r *AuditRepository) List(ctx context.Context, decisions bool, query string, page, perPage int) ([]models.AuditEntry, int, error) {
	query = escapeLike(query)
	var total int
	if err := r.db.GetContext(ctx, &total, "SELECT COUNT(*)"+auditEntries, decisions, query); err != nil {
		return nil, 0, err
	}
	entries := []models.AuditEntry{}
	err := r.db.SelectContext(ctx, &entries, `
		SELECT a.id, a.action, about.kind, name.actor, name.person, name.title,
			COALESCE(NULLIF(a.details, 'null'), '{}') AS details, a.created_at`+auditEntries+`
		ORDER BY a.created_at DESC, a.id LIMIT $3 OFFSET $4`, decisions, query, perPage, (page-1)*perPage)
	return entries, total, err
}

// RemoveOldSignIns deletes what is known about sign-ins after 90 days, because it holds
// internet addresses. The privacy page promises that. Decisions of moderators stay.
func (r *AuditRepository) RemoveOldSignIns(ctx context.Context) error {
	_, err := r.db.ExecContext(ctx, "DELETE FROM audit_logs WHERE action LIKE 'auth.%' AND created_at < NOW() - INTERVAL '90 days'")
	return err
}
