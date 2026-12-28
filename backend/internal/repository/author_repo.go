package repository

import (
	"context"
	"database/sql"
	"errors"
	"log"
	"strconv"
	"strings"
	"time"

	"aetha-backend/internal/content"
	"aetha-backend/internal/models"
	"aetha-backend/internal/phonetic"

	"github.com/google/uuid"
	"github.com/jmoiron/sqlx"
	"github.com/lib/pq"
)

type AuthorRepository struct {
	db *sqlx.DB
}

func NewAuthorRepository(db *sqlx.DB) *AuthorRepository {
	return &AuthorRepository{db: db}
}

func normalizeNovelStatus(status string) string {
	switch strings.ToLower(strings.TrimSpace(status)) {
	case "completed":
		return "completed"
	case "hiatus":
		return "hiatus"
	default:
		return "ongoing"
	}
}

// There are three kinds of work: a novel in chapters, a short story and a poem.
func normalizeNovelType(novelType string) string {
	switch normalized := strings.ToLower(strings.TrimSpace(novelType)); normalized {
	case "short_story", "poetry":
		return normalized
	default:
		return "web_novel"
	}
}

const (
	maxTags      = 10
	maxTagLength = 30
)

// normalizeTags lower-cases, de-duplicates and bounds author-supplied tags.
func normalizeTags(tags []string) pq.StringArray {
	seen := map[string]struct{}{}
	out := pq.StringArray{}
	for _, tag := range tags {
		tag = strings.ToLower(strings.Join(strings.Fields(strings.TrimLeft(strings.TrimSpace(tag), "#")), " "))
		if tag == "" || len([]rune(tag)) > maxTagLength {
			continue
		}
		if _, dup := seen[tag]; dup {
			continue
		}
		seen[tag] = struct{}{}
		if out = append(out, tag); len(out) == maxTags {
			break
		}
	}
	return out
}

func normalizeNovelLanguage(language string) string {
	switch strings.ToLower(strings.TrimSpace(language)) {
	case "si", "sinhala":
		return "si"
	case "ta", "tamil":
		return "ta"
	case "bilingual", "si-en", "en-si":
		return "bilingual"
	default:
		return "en"
	}
}

func normalizeChapterStatus(status string) string {
	switch strings.ToLower(strings.TrimSpace(status)) {
	case "published":
		return "published"
	case "scheduled":
		return "scheduled"
	default:
		return "draft"
	}
}

func sanitizeChapterIDs(chapterIDs []string) []string {
	seen := make(map[string]struct{}, len(chapterIDs))
	cleaned := make([]string, 0, len(chapterIDs))
	for _, chapterID := range chapterIDs {
		chapterID = strings.TrimSpace(chapterID)
		if chapterID == "" {
			continue
		}
		if _, exists := seen[chapterID]; exists {
			continue
		}
		seen[chapterID] = struct{}{}
		cleaned = append(cleaned, chapterID)
	}
	return cleaned
}

// ===================== Novel Management =====================

const longestAddress = 60

// storyAddress is what a link to a story or a challenge ends with. Titles may repeat, so a
// part of the id goes with them.
func storyAddress(title, id string) string {
	return strings.TrimPrefix(phonetic.Address(title, longestAddress)+"-"+id, "-")
}

func (r *AuthorRepository) CreateNovel(ctx context.Context, authorID string, req *models.CreateNovelRequest) (*models.Novel, error) {
	uid := uuid.New()
	if req.ID != "" {
		var err error
		if uid, err = uuid.Parse(req.ID); err != nil {
			return nil, refuse("the story id is not valid")
		}
	}
	id := uid.String()
	novelSlug := storyAddress(req.Title, id[:8])
	status := normalizeNovelStatus(req.Status)
	novelType := normalizeNovelType(req.NovelType)
	language := normalizeNovelLanguage(req.Language)

	tx, err := r.db.BeginTxx(ctx, nil)
	if err != nil {
		return nil, err
	}
	defer tx.Rollback()

	novel := &models.Novel{}
	err = tx.GetContext(ctx, novel, `
		INSERT INTO novels (id, title, slug, author_id, description, cover_url, status, language, novel_type, tags, author)
		VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10,
			(SELECT COALESCE(NULLIF(display_name, ''), username) FROM users WHERE id = $4))
		ON CONFLICT (id) DO NOTHING RETURNING *`,
		id, req.Title, novelSlug, authorID, req.Description, req.CoverURL, status, language, novelType, normalizeTags(req.Tags))
	if errors.Is(err, sql.ErrNoRows) {
		// This story arrived before, but the browser did not hear about it.
		if err := tx.Rollback(); err != nil {
			return nil, err
		}
		return r.UpdateNovel(ctx, id, authorID, &models.UpdateNovelRequest{
			Title: &req.Title, Description: &req.Description, CoverURL: &req.CoverURL, Status: &req.Status, Language: &req.Language,
			NovelType: &req.NovelType, GenreIDs: req.GenreIDs, WarningIDs: req.WarningIDs, Tags: req.Tags,
		})
	}
	if err != nil {
		return nil, err
	}

	// Set genres
	for _, gID := range req.GenreIDs {
		_, err = tx.ExecContext(ctx,
			"INSERT INTO novel_genres (novel_id, genre_id) VALUES ($1, $2) ON CONFLICT DO NOTHING",
			id, gID)
		if err != nil {
			return nil, err
		}
	}

	for _, warningID := range req.WarningIDs {
		_, err = tx.ExecContext(ctx,
			"INSERT INTO novel_warnings (novel_id, warning_id) VALUES ($1, $2) ON CONFLICT DO NOTHING",
			id, warningID)
		if err != nil {
			return nil, err
		}
	}

	if err := refreshDerivedFields(ctx, tx, novel); err != nil {
		return nil, err
	}
	return novel, tx.Commit()
}

// NovelOpening is the beginning of the text, without the marks for bold and italics. Lists
// show it for a poem, whose first lines say more than any description, and for a story
// that has none. Migration 7 fills it in the same way.
const NovelOpening = `CASE WHEN novel_type = 'poetry' OR BTRIM(COALESCE(description, '')) = '' THEN COALESCE((
	SELECT LEFT(BTRIM(REGEXP_REPLACE(LEFT(content_md, 500), '[*_~#>\\]', '', 'g'), E' \n\r\t'), 240)
	FROM chapters WHERE novel_id = novels.id AND status = 'published' ORDER BY chapter_number LIMIT 1), '') ELSE '' END`

// refreshDerivedFields stores what follows from a story's title, description, tags and
// warnings: how it can be found and shown, and whether it is for adults only.
func refreshDerivedFields(ctx context.Context, tx *sqlx.Tx, novel *models.Novel) error {
	return tx.GetContext(ctx, novel, `
		UPDATE novels SET search_key = $2, opening = `+NovelOpening+`, adult = EXISTS (
			SELECT 1 FROM novel_warnings nw JOIN content_warnings w ON w.id = nw.warning_id
			WHERE nw.novel_id = $1 AND w.slug = 'sexual-content')
		WHERE id = $1 RETURNING *`, novel.ID, searchKey(novel.Title, novel.Author, novel.Tags))
}

// onePart is the condition for a novel n to be one text, such as a poem. It has one title
// for the reader, so its writer changes it once: in the text or in the settings.
const onePart = "n.status = 'completed' AND (SELECT COUNT(*) FROM chapters WHERE novel_id = n.id) = 1"

func (r *AuthorRepository) UpdateNovel(ctx context.Context, novelID, authorID string, req *models.UpdateNovelRequest) (*models.Novel, error) {
	// Everything below, including genres and warnings, requires ownership.
	owned := &models.Novel{}
	if err := r.db.GetContext(ctx, owned, "SELECT * FROM novels WHERE id = $1 AND author_id = $2", novelID, authorID); err != nil {
		return nil, notFound(err, "novel not found or not owned by author")
	}

	// Build dynamic update
	sets := []string{}
	args := []any{}
	idx := 1

	if req.Title != nil {
		sets = append(sets, "title = $"+strconv.Itoa(idx))
		args = append(args, *req.Title)
		idx++
		// The slug stays as it was: links already shared must keep working.
	}
	if req.Description != nil {
		sets = append(sets, "description = $"+strconv.Itoa(idx))
		args = append(args, *req.Description)
		idx++
	}
	if req.CoverURL != nil {
		sets = append(sets, "cover_url = $"+strconv.Itoa(idx))
		args = append(args, *req.CoverURL)
		idx++
	}
	if req.Status != nil {
		sets = append(sets, "status = $"+strconv.Itoa(idx))
		args = append(args, normalizeNovelStatus(*req.Status))
		idx++
	}
	if req.Language != nil {
		sets = append(sets, "language = $"+strconv.Itoa(idx))
		args = append(args, normalizeNovelLanguage(*req.Language))
		idx++
	}
	if req.NovelType != nil {
		sets = append(sets, "novel_type = $"+strconv.Itoa(idx))
		args = append(args, normalizeNovelType(*req.NovelType))
		idx++
	}

	if req.Tags != nil {
		sets = append(sets, "tags = $"+strconv.Itoa(idx))
		args = append(args, normalizeTags(req.Tags))
		idx++
	}

	if len(sets) == 0 && req.GenreIDs == nil && req.WarningIDs == nil {
		return owned, nil
	}

	tx, err := r.db.BeginTxx(ctx, nil)
	if err != nil {
		return nil, err
	}
	defer tx.Rollback()

	if req.Title != nil {
		if _, err := tx.ExecContext(ctx, `
			UPDATE chapters c SET title = $2, updated_at = NOW() FROM novels n
			WHERE n.id = $1 AND c.novel_id = n.id AND c.title = n.title AND c.title <> $2 AND `+onePart, novelID, *req.Title); err != nil {
			return nil, err
		}
	}
	if len(sets) > 0 {
		sets = append(sets, "updated_at = NOW()")
		query := "UPDATE novels SET " + strings.Join(sets, ", ") +
			" WHERE id = $" + strconv.Itoa(idx) + " AND author_id = $" + strconv.Itoa(idx+1)
		args = append(args, novelID, authorID)
		_, err = tx.ExecContext(ctx, query, args...)
		if err != nil {
			return nil, err
		}
	}

	// Update genres if provided
	if req.GenreIDs != nil {
		if err := replaceLinks(ctx, tx, "novel_genres", "genre_id", novelID, req.GenreIDs); err != nil {
			return nil, err
		}
	}

	if req.WarningIDs != nil {
		if err := replaceLinks(ctx, tx, "novel_warnings", "warning_id", novelID, req.WarningIDs); err != nil {
			return nil, err
		}
	}

	novel := &models.Novel{}
	if err := tx.GetContext(ctx, novel, "SELECT * FROM novels WHERE id = $1", novelID); err != nil {
		return nil, err
	}
	if err := refreshDerivedFields(ctx, tx, novel); err != nil {
		return nil, err
	}
	return novel, tx.Commit()
}

// replaceLinks swaps the rows of a novel join table. table and column are constants.
func replaceLinks(ctx context.Context, tx *sqlx.Tx, table, column, novelID string, ids []string) error {
	if _, err := tx.ExecContext(ctx, "DELETE FROM "+table+" WHERE novel_id = $1", novelID); err != nil {
		return err
	}
	for _, id := range ids {
		if _, err := tx.ExecContext(ctx,
			"INSERT INTO "+table+" (novel_id, "+column+") VALUES ($1, $2) ON CONFLICT DO NOTHING", novelID, id); err != nil {
			return err
		}
	}
	return nil
}

// firstPublished is the publishing date of a chapter that goes public. Neither a
// corrected typo nor taking a chapter back and publishing it again makes it new, or
// writers could keep an old story on top of the latest updates.
const firstPublished = `CASE
	WHEN status = 'published' THEN COALESCE(published_at, NOW())
	ELSE COALESCE(notified_at, NOW()) END`

// refreshNovelStats recomputes the numbers derived from published chapters.
func refreshNovelStats(ctx context.Context, db sqlx.ExtContext, novelID string) error {
	_, err := db.ExecContext(ctx, `
		UPDATE novels SET
			chapter_count   = s.chapters,
			word_count      = s.words,
			last_chapter_at = s.last_at,
			opening         = `+NovelOpening+`,
			updated_at      = NOW()
		FROM (
			SELECT COUNT(*) AS chapters, COALESCE(SUM(word_count), 0) AS words, MAX(published_at) AS last_at
			FROM chapters WHERE novel_id = $1 AND status = 'published'
		) s
		WHERE id = $1`, novelID)
	return err
}

// notifyFollowers tells followers about newly published chapters. Each chapter is
// announced once, and a batch published together sends one notice per novel. The notice
// opens the chapter for people who have read up to it. To others it would show the end
// of the story and lose their place, so they get the page of the story instead.
func notifyFollowers(ctx context.Context, db sqlx.ExtContext, novelID string) error {
	_, err := db.ExecContext(ctx, `
		WITH fresh AS (
			UPDATE chapters SET notified_at = NOW()
			WHERE novel_id = $1 AND status = 'published' AND notified_at IS NULL
			RETURNING chapter_number, title
		), first_new AS (
			SELECT chapter_number, title, COALESCE((SELECT MAX(chapter_number) FROM chapters
				WHERE novel_id = $1 AND status = 'published' AND chapter_number < fresh.chapter_number), 0) AS previous
			FROM fresh ORDER BY chapter_number LIMIT 1
		)
		INSERT INTO notifications (user_id, actor_id, type, title, body, link)
		SELECT f.user_id, n.author_id, 'new_chapter', LEFT(n.title, 300), LEFT('#' || c.chapter_number || ' ' || c.title, 500),
			'/novel/' || n.slug || CASE WHEN COALESCE(p.chapter_number, 0) >= c.previous THEN '/' || c.chapter_number ELSE '' END
		FROM first_new c
		JOIN novels n ON n.id = $1 AND n.hidden = FALSE
		JOIN follows f ON f.novel_id = n.id
		LEFT JOIN reading_progress p ON p.novel_id = n.id AND p.user_id = f.user_id`, novelID)
	return err
}

// announceStory notes when a story first appeared and tells the people who follow
// its writer. That happens once: taking a story back and publishing it again does not
// make it new. Stories for adults are not announced, since a follower may be a child.
// A poet who brings twenty poems in one evening is announced once: whoever has not
// looked at the first notice of the day gets no second one.
func announceStory(ctx context.Context, db sqlx.ExtContext, novelID string) error {
	_, err := db.ExecContext(ctx, `
		WITH fresh AS (
			UPDATE novels SET first_published_at = NOW()
			WHERE id = $1 AND first_published_at IS NULL AND chapter_count > 0 AND hidden = FALSE
			RETURNING id, title, slug, author, author_id, adult, status = 'completed' AND chapter_count = 1 AS one_part
		)
		INSERT INTO notifications (user_id, actor_id, type, title, body, link)
		SELECT af.user_id, n.author_id, 'new_story', LEFT(n.author, 300), LEFT(n.title, 500),
			'/novel/' || n.slug || CASE WHEN n.one_part THEN '/1' ELSE '' END
		FROM fresh n JOIN author_follows af ON af.author_id = n.author_id
		WHERE n.adult = FALSE
			AND NOT EXISTS (SELECT 1 FROM follows f WHERE f.novel_id = n.id AND f.user_id = af.user_id)
			AND NOT EXISTS (
				SELECT 1 FROM notifications earlier
				WHERE earlier.user_id = af.user_id AND earlier.actor_id = n.author_id AND earlier.type = 'new_story'
					AND NOT earlier.is_read AND earlier.created_at > NOW() - INTERVAL '1 day')`, novelID)
	return err
}

// afterChapterChange runs the bookkeeping every chapter write needs.
func (r *AuthorRepository) afterChapterChange(ctx context.Context, novelID string) {
	if err := refreshNovelStats(ctx, r.db, novelID); err != nil {
		log.Printf("refresh novel stats %s: %v", novelID, err)
	}
	if err := notifyFollowers(ctx, r.db, novelID); err != nil {
		log.Printf("notify followers %s: %v", novelID, err)
	}
	if err := announceStory(ctx, r.db, novelID); err != nil {
		log.Printf("announce story %s: %v", novelID, err)
	}
}

func (r *AuthorRepository) GetAuthorNovels(ctx context.Context, authorID string) ([]models.Novel, error) {
	novels := []models.Novel{}
	err := r.db.SelectContext(ctx, &novels,
		"SELECT * FROM novels WHERE author_id = $1 ORDER BY updated_at DESC", authorID)
	return novels, err
}

// GetPublicAuthorNovels leaves out drafts and taken-down novels. It also says how many
// stories for adults it left out, so that a visitor is not shown an empty page.
func (r *AuthorRepository) GetPublicAuthorNovels(ctx context.Context, authorID string, adult bool) ([]models.Novel, int, error) {
	novels := []models.Novel{}
	if err := r.db.SelectContext(ctx, &novels,
		"SELECT n.* FROM novels n WHERE n.author_id = $1 AND "+publicNovel+forEveryone(adult)+" ORDER BY n.last_chapter_at DESC NULLS LAST", authorID); err != nil {
		return nil, 0, err
	}
	leftOut := 0
	if !adult {
		if err := r.db.GetContext(ctx, &leftOut,
			"SELECT COUNT(*) FROM novels n WHERE n.author_id = $1 AND "+publicNovel+" AND n.adult", authorID); err != nil {
			return nil, 0, err
		}
	}
	return novels, leftOut, nil
}

func (r *AuthorRepository) GetAuthorNovel(ctx context.Context, novelID, authorID string) (*models.NovelWithGenres, error) {
	novel := &models.Novel{}
	if err := r.db.GetContext(ctx, novel, "SELECT * FROM novels WHERE id = $1 AND author_id = $2", novelID, authorID); err != nil {
		return nil, err
	}

	genres, err := NewNovelRepository(r.db).GetGenresByNovelID(ctx, novelID)
	if err != nil {
		return nil, err
	}
	warnings, err := NewNovelRepository(r.db).GetWarningsByNovelID(ctx, novelID)
	if err != nil {
		return nil, err
	}

	return &models.NovelWithGenres{
		Novel:    *novel,
		Genres:   genres,
		Warnings: warnings,
	}, nil
}

func (r *AuthorRepository) DeleteNovel(ctx context.Context, novelID, authorID string) error {
	res, err := r.db.ExecContext(ctx, "DELETE FROM novels WHERE id = $1 AND author_id = $2", novelID, authorID)
	if err != nil {
		return err
	}
	rows, _ := res.RowsAffected()
	if rows == 0 {
		return refuse("novel not found or not owned by author")
	}
	return nil
}

// ===================== Chapter Management =====================

func (r *AuthorRepository) CreateChapter(ctx context.Context, novelID, authorID string, req *models.CreateChapterRequest) (*models.Chapter, error) {
	tx, err := r.db.BeginTxx(ctx, nil)
	if err != nil {
		return nil, err
	}
	defer tx.Rollback()

	// The lock makes a second save wait for the first, so they cannot get one number.
	var ownerID *string
	err = tx.GetContext(ctx, &ownerID, "SELECT author_id FROM novels WHERE id = $1 FOR UPDATE", novelID)
	if err != nil || ownerID == nil || *ownerID != authorID {
		return nil, notFound(err, "novel not found or not owned by author")
	}

	id := req.ID
	if id == "" {
		id = uuid.New().String()
	} else if err := uuid.Validate(id); err != nil {
		return nil, refuse("the chapter id is not valid")
	}
	var earlier models.Chapter
	switch err := tx.GetContext(ctx, &earlier, "SELECT * FROM chapters WHERE id = $1", id); {
	case err == nil:
		// This chapter arrived before, but the browser did not hear about it.
		if earlier.NovelID != novelID {
			return nil, refuse("the chapter id is not valid")
		}
		if err := tx.Rollback(); err != nil {
			return nil, err
		}
		return r.UpdateChapter(ctx, id, authorID, &models.UpdateChapterRequest{
			Base: &earlier.CreatedAt, Title: &req.Title, ContentMD: &req.ContentMD, AuthorNote: &req.AuthorNote,
			Status: &req.Status, PublishAt: &req.PublishAt,
		})
	case !errors.Is(err, sql.ErrNoRows):
		return nil, err
	}

	status := normalizeChapterStatus(req.Status)

	var publishedAt *time.Time
	if status == "published" {
		now := time.Now()
		publishedAt = &now
	} else if status == "scheduled" {
		if strings.TrimSpace(req.PublishAt) == "" {
			return nil, refuse("publish_at is required for scheduled chapters")
		}
		parsed, err := time.Parse(time.RFC3339, req.PublishAt)
		if err != nil {
			return nil, refuse("publish_at must be a valid ISO8601 timestamp")
		}
		publishedAt = &parsed
	}

	chapter := &models.Chapter{}
	err = tx.GetContext(ctx, chapter, `
		INSERT INTO chapters (id, novel_id, chapter_number, title, content, content_md, word_count, status, published_at, author_note)
		SELECT $1, $2, COALESCE(MAX(chapter_number), 0) + 1, $3, $4, $5, $6, $7, $8, $9 FROM chapters WHERE novel_id = $2
		RETURNING *`,
		id, novelID, req.Title, content.Render(req.ContentMD), req.ContentMD, content.WordCount(req.ContentMD),
		status, publishedAt, strings.TrimSpace(req.AuthorNote))
	if err != nil {
		return nil, err
	}
	if err := tx.Commit(); err != nil {
		return nil, err
	}

	if status == "published" {
		r.afterChapterChange(ctx, novelID)
	}

	return chapter, nil
}

// ErrChapterChanged says that a chapter is no longer the version somebody has changed.
var ErrChapterChanged = refuse("this chapter was changed somewhere else in the meantime")

func (r *AuthorRepository) UpdateChapter(ctx context.Context, chapterID, authorID string, req *models.UpdateChapterRequest) (*models.Chapter, error) {
	// Verify ownership through novel
	var oldTitle string
	err := r.db.GetContext(ctx, &oldTitle, `
		SELECT c.title FROM chapters c JOIN novels n ON c.novel_id = n.id WHERE c.id = $1 AND n.author_id = $2`, chapterID, authorID)
	if err != nil {
		return nil, notFound(err, "chapter not found or not owned by author")
	}

	sets := []string{}
	args := []any{}
	idx := 1

	if req.Title != nil {
		sets = append(sets, "title = $"+strconv.Itoa(idx))
		args = append(args, *req.Title)
		idx++
	}
	if req.AuthorNote != nil {
		sets = append(sets, "author_note = $"+strconv.Itoa(idx))
		args = append(args, strings.TrimSpace(*req.AuthorNote))
		idx++
	}
	if req.ContentMD != nil {
		sets = append(sets, "content_md = $"+strconv.Itoa(idx))
		args = append(args, *req.ContentMD)
		idx++
		sets = append(sets, "content = $"+strconv.Itoa(idx))
		args = append(args, content.Render(*req.ContentMD))
		idx++
		wordCount := content.WordCount(*req.ContentMD)
		sets = append(sets, "word_count = $"+strconv.Itoa(idx))
		args = append(args, wordCount)
		idx++
	}
	if req.Status != nil {
		normalizedStatus := normalizeChapterStatus(*req.Status)
		sets = append(sets, "status = $"+strconv.Itoa(idx))
		args = append(args, normalizedStatus)
		idx++
		if normalizedStatus == "published" {
			sets = append(sets, "published_at = "+firstPublished)
		} else if normalizedStatus == "draft" {
			sets = append(sets, "published_at = NULL")
		} else if normalizedStatus == "scheduled" {
			if req.PublishAt == nil || strings.TrimSpace(*req.PublishAt) == "" {
				return nil, refuse("publish_at is required for scheduled chapters")
			}
			parsed, err := time.Parse(time.RFC3339, *req.PublishAt)
			if err != nil {
				return nil, refuse("publish_at must be a valid ISO8601 timestamp")
			}
			sets = append(sets, "published_at = $"+strconv.Itoa(idx))
			args = append(args, parsed)
			idx++
		}
	}

	if len(sets) == 0 {
		chapter := &models.Chapter{}
		err := r.db.GetContext(ctx, chapter, "SELECT * FROM chapters WHERE id = $1", chapterID)
		return chapter, err
	}

	sets = append(sets, "updated_at = NOW()")
	query := "UPDATE chapters SET " + strings.Join(sets, ", ") + " WHERE id = $" + strconv.Itoa(idx)
	args = append(args, chapterID)
	if req.Base != nil {
		query += " AND updated_at = $" + strconv.Itoa(idx+1)
		args = append(args, *req.Base)
	}

	tx, err := r.db.BeginTxx(ctx, nil)
	if err != nil {
		return nil, err
	}
	defer tx.Rollback()

	chapter := &models.Chapter{}
	err = tx.GetContext(ctx, chapter, query+" RETURNING *", args...)
	if errors.Is(err, sql.ErrNoRows) && req.Base != nil {
		return nil, ErrChapterChanged
	}
	if err != nil {
		return nil, err
	}
	if chapter.Title != oldTitle {
		novel := &models.Novel{}
		err := tx.GetContext(ctx, novel,
			"UPDATE novels n SET title = $2 WHERE n.id = $1 AND n.title = $3 AND "+onePart+" RETURNING *", chapter.NovelID, chapter.Title, oldTitle)
		if err == nil {
			err = refreshDerivedFields(ctx, tx, novel)
		}
		if err != nil && !errors.Is(err, sql.ErrNoRows) {
			return nil, err
		}
	}
	if err := tx.Commit(); err != nil {
		return nil, err
	}

	r.afterChapterChange(ctx, chapter.NovelID)

	return chapter, nil
}

func (r *AuthorRepository) GetChaptersByNovel(ctx context.Context, novelID, authorID string) ([]models.ChapterListItem, error) {
	// Verify ownership
	var ownerID string
	err := r.db.GetContext(ctx, &ownerID, "SELECT author_id FROM novels WHERE id = $1", novelID)
	if err != nil || ownerID != authorID {
		return nil, notFound(err, "novel not found or not owned by author")
	}

	chapters := []models.ChapterListItem{}
	err = r.db.SelectContext(ctx, &chapters, `
		SELECT id, novel_id, chapter_number, title, word_count, views, like_count, status, published_at, created_at
		FROM chapters WHERE novel_id = $1 ORDER BY chapter_number ASC`, novelID)
	return chapters, err
}

func (r *AuthorRepository) GetChapterByID(ctx context.Context, chapterID, authorID string) (*models.Chapter, error) {
	var ownerID string
	err := r.db.GetContext(ctx, &ownerID, `
		SELECT n.author_id FROM chapters c JOIN novels n ON c.novel_id = n.id WHERE c.id = $1`, chapterID)
	if err != nil || ownerID != authorID {
		return nil, notFound(err, "chapter not found or not owned by author")
	}

	var chapter models.Chapter
	err = r.db.GetContext(ctx, &chapter, "SELECT * FROM chapters WHERE id = $1", chapterID)
	if err != nil {
		return nil, err
	}
	return &chapter, nil
}

// NovelRef identifies a novel for cache invalidation.
type NovelRef struct {
	ID   string `db:"id"`
	Slug string `db:"slug"`
}

func (r *AuthorRepository) GetNovelRefByChapterID(ctx context.Context, chapterID, authorID string) (NovelRef, error) {
	var ref NovelRef
	err := r.db.GetContext(ctx, &ref, `
		SELECT n.id, n.slug FROM chapters c
		JOIN novels n ON c.novel_id = n.id
		WHERE c.id = $1 AND n.author_id = $2`, chapterID, authorID)
	return ref, err
}

func (r *AuthorRepository) DeleteChapter(ctx context.Context, chapterID, authorID string) error {
	var novelID string
	err := r.db.GetContext(ctx, &novelID, `
		DELETE FROM chapters c USING novels n
		WHERE c.novel_id = n.id AND c.id = $1 AND n.author_id = $2
		RETURNING c.novel_id`, chapterID, authorID)
	if err != nil {
		return notFound(err, "chapter not found or not owned by author")
	}
	return refreshNovelStats(ctx, r.db, novelID)
}

func (r *AuthorRepository) BulkChapterAction(ctx context.Context, novelID, authorID string, req *models.BulkChapterActionRequest) (int, error) {
	var ownerID string
	err := r.db.GetContext(ctx, &ownerID, "SELECT author_id FROM novels WHERE id = $1", novelID)
	if err != nil || ownerID != authorID {
		return 0, notFound(err, "novel not found or not owned by author")
	}

	chapterIDs := sanitizeChapterIDs(req.ChapterIDs)
	if len(chapterIDs) == 0 {
		return 0, refuse("chapter_ids is required")
	}

	action := strings.ToLower(strings.TrimSpace(req.Action))
	switch action {
	case "publish", "draft", "delete":
	default:
		return 0, refuse("unsupported bulk action")
	}

	var matched int
	err = r.db.GetContext(ctx, &matched, `
		SELECT COUNT(*) FROM chapters WHERE novel_id = $1 AND id = ANY($2)`,
		novelID, pq.Array(chapterIDs))
	if err != nil {
		return 0, err
	}
	if matched != len(chapterIDs) {
		return 0, refuse("one or more chapters were not found")
	}

	tx, err := r.db.BeginTxx(ctx, nil)
	if err != nil {
		return 0, err
	}
	defer tx.Rollback()

	var res sql.Result
	switch action {
	case "publish":
		var tooShort int
		if err := tx.GetContext(ctx, &tooShort, `
			SELECT COUNT(*) FROM chapters
			WHERE novel_id = $1 AND id = ANY($2) AND (TRIM(title) = '' OR LENGTH(TRIM(content_md)) < 20)`,
			novelID, pq.Array(chapterIDs)); err != nil {
			return 0, err
		}
		if tooShort > 0 {
			return 0, refuse("%d selected chapters have no title or almost no text; finish them before publishing", tooShort)
		}
		res, err = tx.ExecContext(ctx, `
			UPDATE chapters
			SET status = 'published', updated_at = NOW(), published_at = `+firstPublished+`
			WHERE novel_id = $1 AND id = ANY($2)`, novelID, pq.Array(chapterIDs))
	case "draft":
		res, err = tx.ExecContext(ctx, `
			UPDATE chapters
			SET status = 'draft', published_at = NULL, updated_at = NOW()
			WHERE novel_id = $1 AND id = ANY($2)`, novelID, pq.Array(chapterIDs))
	case "delete":
		res, err = tx.ExecContext(ctx, `
			DELETE FROM chapters WHERE novel_id = $1 AND id = ANY($2)`, novelID, pq.Array(chapterIDs))
	}
	if err != nil {
		return 0, err
	}

	rowsAffected, err := res.RowsAffected()
	if err != nil {
		return 0, err
	}

	if err := refreshNovelStats(ctx, tx, novelID); err != nil {
		return 0, err
	}
	if err := notifyFollowers(ctx, tx, novelID); err != nil {
		return 0, err
	}
	if err := announceStory(ctx, tx, novelID); err != nil {
		return 0, err
	}

	if err := tx.Commit(); err != nil {
		return 0, err
	}

	return int(rowsAffected), nil
}

// PublishDueChapters publishes scheduled chapters whose time has come and returns
// the novels that changed. Those of a suspended writer wait until the writer is back.
func (r *AuthorRepository) PublishDueChapters(ctx context.Context) ([]NovelRef, error) {
	refs := []NovelRef{}
	err := r.db.SelectContext(ctx, &refs, `
		WITH due AS (
			UPDATE chapters c SET status = 'published', updated_at = NOW(), published_at = COALESCE(c.notified_at, c.published_at)
			FROM novels n LEFT JOIN users u ON u.id = n.author_id
			WHERE n.id = c.novel_id AND u.suspended_at IS NULL
				AND c.status = 'scheduled' AND c.published_at IS NOT NULL AND c.published_at <= NOW()
			RETURNING c.novel_id
		)
		SELECT DISTINCT n.id, n.slug FROM due JOIN novels n ON n.id = due.novel_id`)
	if err != nil {
		return nil, err
	}
	for _, ref := range refs {
		r.afterChapterChange(ctx, ref.ID)
	}
	return refs, nil
}

// ===================== Analytics =====================

type AuthorStats struct {
	TotalNovels   int   `json:"total_novels" db:"total_novels"`
	TotalChapters int   `json:"total_chapters" db:"total_chapters"`
	TotalViews    int64 `json:"total_views" db:"total_views"`
	TotalFollows  int   `json:"total_follows" db:"total_follows"`
}

func (r *AuthorRepository) GetStats(ctx context.Context, authorID string) (*AuthorStats, error) {
	stats := &AuthorStats{}
	err := r.db.GetContext(ctx, stats, `
		SELECT 
			(SELECT COUNT(*) FROM novels WHERE author_id = $1) as total_novels,
			(SELECT COUNT(*) FROM chapters c JOIN novels n ON c.novel_id = n.id WHERE n.author_id = $1) as total_chapters,
			(SELECT COALESCE(SUM(views), 0) FROM novels WHERE author_id = $1) as total_views,
			`+writerFollowers+` as total_follows
	`, authorID)
	if err != nil {
		log.Printf("error getting author stats: %v", err)
	}
	return stats, err
}

// NovelStats answers two questions a writer has: is anybody reading, and where do
// they stop?
type NovelStats struct {
	Days      []DayReads     `json:"days"` // the last 30 days, oldest first
	Chapters  []ChapterReads `json:"chapters"`
	Followers int            `json:"followers"`
	Saves     int            `json:"saves"`
}

type DayReads struct {
	Day   string `json:"day" db:"day"`
	Reads int64  `json:"reads" db:"reads"`
}

type ChapterReads struct {
	Number   int    `json:"number" db:"chapter_number"`
	Title    string `json:"title" db:"title"`
	Reads    int64  `json:"reads" db:"views"`
	Likes    int    `json:"likes" db:"like_count"`
	Comments int    `json:"comments" db:"comments"`
}

func (r *AuthorRepository) GetNovelStats(ctx context.Context, novelID, authorID string) (*NovelStats, error) {
	stats := &NovelStats{Days: []DayReads{}, Chapters: []ChapterReads{}}
	if err := r.db.GetContext(ctx, &stats.Followers,
		"SELECT follower_count FROM novels WHERE id = $1 AND author_id = $2", novelID, authorID); err != nil {
		return nil, notFound(err, "novel not found or not owned by author")
	}
	if err := r.db.GetContext(ctx, &stats.Saves, `
		SELECT COUNT(DISTINCT l.user_id) FROM reading_list_items i JOIN reading_lists l ON l.id = i.list_id
		WHERE i.novel_id = $1`, novelID); err != nil {
		return nil, err
	}
	if err := r.db.SelectContext(ctx, &stats.Days, `
		SELECT to_char(d.day, 'YYYY-MM-DD') AS day, COALESCE(v.views, 0) AS reads
		FROM (SELECT `+colomboToday+` - ago AS day FROM generate_series(0, 29) ago) d
		LEFT JOIN novel_daily_views v ON v.novel_id = $1 AND v.day = d.day
		ORDER BY d.day`, novelID); err != nil {
		return nil, err
	}
	err := r.db.SelectContext(ctx, &stats.Chapters, `
		SELECT c.chapter_number, c.title, c.views, c.like_count,
			(SELECT COUNT(*) FROM comments co WHERE co.chapter_id = c.id AND co.deleted_at IS NULL AND co.hidden = FALSE) AS comments
		FROM chapters c WHERE c.novel_id = $1 AND c.status = 'published' ORDER BY c.chapter_number`, novelID)
	return stats, err
}

// ExportChapter is one chapter of a downloaded manuscript.
type ExportChapter struct {
	Title     string `db:"title"`
	ContentMD string `db:"content_md"`
}

var ErrStoryTooLong = refuse("this story is too long for one file")

// GetManuscript returns everything a writer has written for a story, drafts included.
func (r *AuthorRepository) GetManuscript(ctx context.Context, novelID, authorID string, maxBytes int64) (*models.Novel, []ExportChapter, error) {
	novel := &models.Novel{}
	if err := r.db.GetContext(ctx, novel, "SELECT * FROM novels WHERE id = $1 AND author_id = $2", novelID, authorID); err != nil {
		return nil, nil, notFound(err, "novel not found or not owned by author")
	}
	var size int64
	if err := r.db.GetContext(ctx, &size,
		"SELECT COALESCE(SUM(OCTET_LENGTH(content_md)), 0) FROM chapters WHERE novel_id = $1", novelID); err != nil {
		return nil, nil, err
	}
	if size > maxBytes {
		return nil, nil, ErrStoryTooLong
	}
	chapters := []ExportChapter{}
	err := r.db.SelectContext(ctx, &chapters,
		"SELECT title, content_md FROM chapters WHERE novel_id = $1 ORDER BY chapter_number", novelID)
	return novel, chapters, err
}
