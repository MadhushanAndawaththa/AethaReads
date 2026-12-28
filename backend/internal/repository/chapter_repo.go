package repository

import (
	"context"

	"aetha-backend/internal/content"
	"aetha-backend/internal/models"

	"github.com/jmoiron/sqlx"
)

type ChapterRepository struct {
	db *sqlx.DB
}

func NewChapterRepository(db *sqlx.DB) *ChapterRepository {
	return &ChapterRepository{db: db}
}

func (r *ChapterRepository) GetByNovelID(ctx context.Context, novelID string) ([]models.ChapterListItem, error) {
	chapters := []models.ChapterListItem{}
	err := r.db.SelectContext(ctx, &chapters, `
		SELECT id, novel_id, chapter_number, title, word_count, views, like_count, status, published_at, created_at
		FROM chapters 
		WHERE novel_id = $1 AND status = 'published'
		ORDER BY chapter_number ASC`, novelID)
	if err != nil {
		return nil, err
	}
	return chapters, nil
}

func (r *ChapterRepository) GetChapter(ctx context.Context, novelID string, chapterNumber int) (*models.Chapter, error) {
	chapter := &models.Chapter{}
	err := r.db.GetContext(ctx, chapter, `
		SELECT * FROM chapters 
		WHERE novel_id = $1 AND chapter_number = $2 AND status = 'published'`, novelID, chapterNumber)
	if err != nil {
		return nil, err
	}
	return chapter, nil
}

// GetLastNumber returns the number of the last chapter readers can see. That is more than
// the chapters there are when the writer has taken one away in between.
func (r *ChapterRepository) GetLastNumber(ctx context.Context, novelID string) (int, error) {
	var last int
	err := r.db.GetContext(ctx, &last, "SELECT COALESCE(MAX(chapter_number), 0) FROM chapters WHERE novel_id = $1 AND status = 'published'", novelID)
	return last, err
}

func (r *ChapterRepository) CountComments(ctx context.Context, chapterID string) (int, error) {
	var total int
	err := r.db.GetContext(ctx, &total, "SELECT COUNT(*) FROM comments WHERE chapter_id = $1 AND deleted_at IS NULL AND hidden = FALSE", chapterID)
	return total, err
}

// RenderPending converts chapters saved before Markdown rendering existed, whose
// content column still holds the raw Markdown source. Safe to run on every start.
func (r *ChapterRepository) RenderPending(ctx context.Context) (int, error) {
	var rows []struct {
		ID        string `db:"id"`
		ContentMD string `db:"content_md"`
	}
	if err := r.db.SelectContext(ctx, &rows,
		"SELECT id, content_md FROM chapters WHERE content_md <> '' AND content = content_md"); err != nil {
		return 0, err
	}
	for _, row := range rows {
		if _, err := r.db.ExecContext(ctx, "UPDATE chapters SET content = $2 WHERE id = $1",
			row.ID, content.Render(row.ContentMD)); err != nil {
			return 0, err
		}
	}
	return len(rows), nil
}

func (r *ChapterRepository) GetAdjacentChapters(ctx context.Context, novelID string, currentNum int) (*int, *int) {
	var prev, next *int

	var prevNum int
	err := r.db.GetContext(ctx, &prevNum, `
		SELECT chapter_number FROM chapters 
		WHERE novel_id = $1 AND chapter_number < $2 AND status = 'published'
		ORDER BY chapter_number DESC LIMIT 1`, novelID, currentNum)
	if err == nil {
		prev = &prevNum
	}

	var nextNum int
	err = r.db.GetContext(ctx, &nextNum, `
		SELECT chapter_number FROM chapters 
		WHERE novel_id = $1 AND chapter_number > $2 AND status = 'published'
		ORDER BY chapter_number ASC LIMIT 1`, novelID, currentNum)
	if err == nil {
		next = &nextNum
	}

	return prev, next
}

// Used for batch preloading into Redis
func (r *ChapterRepository) GetRecentChapters(ctx context.Context, limit int) ([]models.Chapter, error) {
	var chapters []models.Chapter
	err := r.db.SelectContext(ctx, &chapters, `
		SELECT c.* FROM chapters c
		JOIN novels n ON c.novel_id = n.id
		WHERE c.status = 'published' AND n.hidden = FALSE
		ORDER BY c.updated_at DESC
		LIMIT $1`, limit)
	return chapters, err
}
