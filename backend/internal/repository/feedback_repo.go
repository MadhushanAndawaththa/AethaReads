package repository

import (
	"context"
	"database/sql"
	"log"

	"aetha-backend/internal/models"

	"github.com/jmoiron/sqlx"
)

// FeedbackRepository holds what readers tell a writer about a chapter with little
// effort: a heart, or a mistake they noticed.
type FeedbackRepository struct {
	db *sqlx.DB
}

func NewFeedbackRepository(db *sqlx.DB) *FeedbackRepository {
	return &FeedbackRepository{db: db}
}

// oneRow turns "nothing matched" into an error.
func oneRow(res sql.Result, err error, reason string) error {
	if err != nil {
		return err
	}
	if rows, _ := res.RowsAffected(); rows == 0 {
		return Refusal(reason)
	}
	return nil
}

// ===================== Hearts =====================

// Like is whether this reader gave a chapter a heart, and how many it has.
type Like struct {
	Liked bool `json:"liked" db:"liked"`
	Count int  `json:"count" db:"like_count"`
}

func (r *FeedbackRepository) GetLike(ctx context.Context, chapterID, reader string) (*Like, error) {
	like := &Like{}
	err := r.db.GetContext(ctx, like, `
		SELECT c.like_count, EXISTS (SELECT 1 FROM chapter_likes WHERE chapter_id = c.id AND reader = $2) AS liked
		FROM chapters c JOIN novels n ON n.id = c.novel_id
		WHERE c.id = $1 AND c.status = 'published' AND n.hidden = FALSE`, chapterID, reader)
	return like, err
}

func (r *FeedbackRepository) SetLike(ctx context.Context, chapterID, reader string, liked bool) (*Like, error) {
	change := `
		INSERT INTO chapter_likes (chapter_id, reader)
		SELECT c.id, $2 FROM chapters c JOIN novels n ON n.id = c.novel_id
		WHERE c.id = $1 AND c.status = 'published' AND n.hidden = FALSE
		ON CONFLICT DO NOTHING`
	if !liked {
		change = "DELETE FROM chapter_likes WHERE chapter_id = $1 AND reader = $2"
	}
	if _, err := r.db.ExecContext(ctx, change, chapterID, reader); err != nil {
		return nil, err
	}
	if _, err := r.db.ExecContext(ctx, `
		UPDATE chapters SET like_count = (SELECT COUNT(*) FROM chapter_likes WHERE chapter_id = $1)
		WHERE id = $1`, chapterID); err != nil {
		return nil, err
	}
	return r.GetLike(ctx, chapterID, reader)
}

// ===================== Corrections =====================

// A reader whose first suggestions were all turned down is not asked for more. This
// is a private line to the writer, so it must not become a way to pester one.
const (
	maxPendingCorrections  = 10
	maxDeclinedCorrections = 3
)

func (r *FeedbackRepository) CreateCorrection(ctx context.Context, chapterID, userID string, req *models.CorrectionRequest) error {
	var story struct {
		NovelID  string  `db:"novel_id"`
		AuthorID *string `db:"author_id"`
		Pending  int     `db:"pending"`
		Declined int     `db:"declined"`
		Accepted int     `db:"accepted"`
	}
	if err := r.db.GetContext(ctx, &story, `
		SELECT n.id AS novel_id, n.author_id, s.pending, s.declined, s.accepted
		FROM chapters c JOIN novels n ON n.id = c.novel_id
		CROSS JOIN LATERAL (
			SELECT COUNT(*) FILTER (WHERE co.status = 'pending') AS pending,
				COUNT(*) FILTER (WHERE co.status = 'declined') AS declined,
				COUNT(*) FILTER (WHERE co.status = 'accepted') AS accepted
			FROM corrections co JOIN chapters cc ON cc.id = co.chapter_id
			WHERE cc.novel_id = n.id AND co.user_id = $2
		) s
		WHERE c.id = $1 AND c.status = 'published' AND n.hidden = FALSE`, chapterID, userID); err != nil {
		return notFound(err, "chapter not found")
	}
	switch {
	case story.AuthorID == nil:
		return refuse("nobody looks after this story any more")
	case *story.AuthorID == userID:
		return refuse("this is your own story; change it in the studio")
	case story.Declined >= maxDeclinedCorrections && story.Accepted == 0:
		return refuse("the writer is not taking more corrections from you on this story")
	case story.Pending >= maxPendingCorrections:
		return refuse("the writer has not looked at your earlier corrections yet; please wait a little")
	}
	if _, err := r.db.ExecContext(ctx, `
		INSERT INTO corrections (chapter_id, user_id, original, suggestion, text_before, text_after)
		VALUES ($1, $2, $3, $4, $5, $6)`,
		chapterID, userID, req.Original, req.Suggestion, req.TextBefore, req.TextAfter); err != nil {
		return err
	}
	// One notice until the writer has seen it, however many corrections come in.
	if _, err := r.db.ExecContext(ctx, `
		INSERT INTO notifications (user_id, actor_id, type, title, body, link)
		SELECT n.author_id, $4, 'correction', LEFT(n.title, 300), LEFT($2 || ' → ' || $3, 500), t.link
		FROM novels n CROSS JOIN LATERAL (SELECT '/dashboard/novel/' || n.id || '#corrections' AS link) t
		WHERE n.id = $1 AND NOT EXISTS (
			SELECT 1 FROM notifications x WHERE x.user_id = n.author_id AND x.link = t.link AND x.is_read = FALSE)`,
		story.NovelID, req.Original, req.Suggestion, userID); err != nil {
		log.Printf("correction notification error: %v", err)
	}
	return nil
}

const correctionSelect = `
	SELECT co.*, c.chapter_number, c.title AS chapter_title, u.display_name AS reader
	FROM corrections co
	JOIN chapters c ON c.id = co.chapter_id
	JOIN novels n ON n.id = c.novel_id
	JOIN users u ON u.id = co.user_id
	WHERE co.status = 'pending' AND n.author_id = $1`

func (r *FeedbackRepository) GetCorrections(ctx context.Context, authorID, novelID string) ([]models.Correction, error) {
	corrections := []models.Correction{}
	err := r.db.SelectContext(ctx, &corrections,
		correctionSelect+" AND n.id = $2 ORDER BY c.chapter_number, co.created_at LIMIT 200", authorID, novelID)
	return corrections, err
}

func (r *FeedbackRepository) CountCorrections(ctx context.Context, novelID string) int {
	var count int
	if err := r.db.GetContext(ctx, &count, `
		SELECT COUNT(*) FROM corrections co JOIN chapters c ON c.id = co.chapter_id
		WHERE c.novel_id = $1 AND co.status = 'pending'`, novelID); err != nil {
		log.Printf("count corrections error: %v", err)
	}
	return count
}

func (r *FeedbackRepository) GetCorrection(ctx context.Context, authorID, correctionID string) (*models.Correction, error) {
	correction := &models.Correction{}
	err := r.db.GetContext(ctx, correction, correctionSelect+" AND co.id = $2", authorID, correctionID)
	return correction, err
}

// ResolveCorrection closes a suggestion. A reader hears about it when it was used.
func (r *FeedbackRepository) ResolveCorrection(ctx context.Context, correction *models.Correction, accepted bool) error {
	status := "declined"
	if accepted {
		status = "accepted"
	}
	if _, err := r.db.ExecContext(ctx,
		"UPDATE corrections SET status = $2, resolved_at = NOW() WHERE id = $1", correction.ID, status); err != nil {
		return err
	}
	if !accepted {
		return nil
	}
	_, err := r.db.ExecContext(ctx, `
		INSERT INTO notifications (user_id, actor_id, type, title, body, link)
		SELECT $2, n.author_id, 'correction_used', LEFT(n.title, 300), LEFT($3, 500), '/novel/' || n.slug || '/' || c.chapter_number
		FROM chapters c JOIN novels n ON n.id = c.novel_id WHERE c.id = $1`,
		correction.ChapterID, correction.UserID, correction.Suggestion)
	return err
}
