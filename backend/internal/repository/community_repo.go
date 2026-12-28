package repository

import (
	"context"
	"database/sql"
	"errors"
	"fmt"
	"log"
	"time"

	"aetha-backend/internal/models"

	"github.com/google/uuid"
	"github.com/jmoiron/sqlx"
)

type CommunityRepository struct {
	db *sqlx.DB
}

func NewCommunityRepository(db *sqlx.DB) *CommunityRepository {
	return &CommunityRepository{db: db}
}

// ===================== Comments (Materialized Path) =====================

func (r *CommunityRepository) CreateComment(ctx context.Context, chapterID, userID string, req *models.CreateCommentRequest) (*models.CommentWithUser, error) {
	id := uuid.New().String()
	depth := 0
	// Paths sort threads chronologically: time first, id only as a tie-break.
	segment := fmt.Sprintf("%016x%s", time.Now().UnixMicro(), id[:8])
	path := segment
	var parentUserID string

	if req.ParentID != nil && *req.ParentID != "" {
		// Get parent to build path
		var parent models.Comment
		err := r.db.GetContext(ctx, &parent,
			"SELECT * FROM comments WHERE id = $1 AND chapter_id = $2 AND deleted_at IS NULL", *req.ParentID, chapterID)
		if err != nil {
			return nil, notFound(err, "parent comment not found")
		}
		if parent.Depth >= 3 {
			return nil, refuse("maximum reply depth reached")
		}
		depth = parent.Depth + 1
		path = parent.Path + "." + segment
		if parent.UserID != nil {
			parentUserID = *parent.UserID
		}
	} else {
		req.ParentID = nil
	}

	res, err := r.db.ExecContext(ctx, `
		INSERT INTO comments (id, chapter_id, user_id, parent_id, path, depth, body)
		SELECT $1, c.id, $3, $4, $5, $6, $7
		FROM chapters c JOIN novels n ON n.id = c.novel_id
		WHERE c.id = $2 AND c.status = 'published' AND n.hidden = FALSE`,
		id, chapterID, userID, req.ParentID, path, depth, req.Body)
	if err != nil {
		return nil, err
	}
	if rows, _ := res.RowsAffected(); rows == 0 {
		return nil, refuse("chapter not found")
	}
	r.notifyComment(ctx, chapterID, userID, parentUserID, req.Body)

	return r.GetComment(ctx, id)
}

// notifyComment tells the person replied to, or the novel's author for a new thread.
func (r *CommunityRepository) notifyComment(ctx context.Context, chapterID, actorID, parentUserID, body string) {
	_, err := r.db.ExecContext(ctx, `
		INSERT INTO notifications (user_id, actor_id, type, title, body, link)
		SELECT t.recipient, a.id, CASE WHEN $3 = '' THEN 'comment' ELSE 'comment_reply' END,
			LEFT(a.display_name || ' · ' || n.title, 300), LEFT($4, 200),
			'/novel/' || n.slug || '/' || c.chapter_number || '#comments'
		FROM chapters c
		JOIN novels n ON n.id = c.novel_id
		JOIN users a ON a.id = $2
		CROSS JOIN LATERAL (SELECT COALESCE(NULLIF($3, '')::uuid, n.author_id) AS recipient) t
		WHERE c.id = $1 AND t.recipient IS NOT NULL AND t.recipient <> a.id`,
		chapterID, actorID, parentUserID, body)
	if err != nil {
		log.Printf("comment notification error: %v", err)
	}
}

const commentSelect = `
	SELECT c.*, COALESCE(u.username, '') AS username, COALESCE(u.display_name, '') AS display_name,
		COALESCE(u.avatar_url, '') AS avatar_url, COALESCE(n.author_id = c.user_id, FALSE) AS is_author
	FROM comments c
	LEFT JOIN users u ON u.id = c.user_id
	JOIN chapters ch ON ch.id = c.chapter_id
	JOIN novels n ON n.id = ch.novel_id`

func (r *CommunityRepository) GetComment(ctx context.Context, id string) (*models.CommentWithUser, error) {
	comment := &models.CommentWithUser{}
	err := r.db.GetContext(ctx, comment, commentSelect+" WHERE c.id = $1 AND c.deleted_at IS NULL AND c.hidden = FALSE", id)
	return comment, err
}

// A removed comment keeps its place while somebody's answer to it can still be read.
const commentShown = `c.chapter_id = $1 AND ((c.deleted_at IS NULL AND c.hidden = FALSE) OR EXISTS (
	SELECT 1 FROM comments reply WHERE reply.chapter_id = c.chapter_id AND reply.path LIKE c.path || '.%'
		AND reply.deleted_at IS NULL AND reply.hidden = FALSE))`

// CommentPage is one page of a chapter's comments. Rows counts the places of removed
// comments too, Visible only what can be read.
type CommentPage struct {
	Comments      []models.CommentWithUser
	Rows, Visible int
}

func (r *CommunityRepository) GetCommentsByChapter(ctx context.Context, chapterID string, page, perPage int) (*CommentPage, error) {
	result := &CommentPage{Comments: []models.CommentWithUser{}}
	var public bool
	if err := r.db.GetContext(ctx, &public, `
		SELECT EXISTS (SELECT 1 FROM chapters c JOIN novels n ON n.id = c.novel_id
			WHERE c.id = $1 AND c.status = 'published' AND n.hidden = FALSE)`, chapterID); err != nil || !public {
		return result, err
	}
	if err := r.db.GetContext(ctx, &result.Rows, "SELECT COUNT(*) FROM comments c WHERE "+commentShown, chapterID); err != nil {
		return nil, err
	}
	if err := r.db.GetContext(ctx, &result.Visible,
		"SELECT COUNT(*) FROM comments WHERE chapter_id = $1 AND deleted_at IS NULL AND hidden = FALSE", chapterID); err != nil {
		return nil, err
	}
	// The conversation somebody has just written in comes first, so that a notice about a
	// comment leads to it. Within a conversation, one thing follows the other.
	if err := r.db.SelectContext(ctx, &result.Comments, commentSelect+" WHERE "+commentShown+`
		ORDER BY MAX(c.created_at) OVER (PARTITION BY SPLIT_PART(c.path, '.', 1)) DESC, c.path
		LIMIT $2 OFFSET $3`, chapterID, perPage, (page-1)*perPage); err != nil {
		return nil, err
	}
	for i := range result.Comments {
		comment := &result.Comments[i]
		if comment.DeletedAt != nil || comment.Hidden {
			comment.Removed = true
			comment.Body, comment.HiddenReason, comment.UserID = "", "", nil
			comment.Username, comment.DisplayName, comment.AvatarURL, comment.IsAuthor = "", "", "", false
		}
	}
	return result, nil
}

// DeleteComment removes a comment for the person who wrote it, or for the writer of
// the story it is about, who needs no moderator to deal with an unkind one.
func (r *CommunityRepository) DeleteComment(ctx context.Context, commentID, userID string) error {
	res, err := r.db.ExecContext(ctx, `
		UPDATE comments c SET deleted_at = NOW()
		FROM chapters ch JOIN novels n ON n.id = ch.novel_id
		WHERE c.id = $1 AND ch.id = c.chapter_id AND c.deleted_at IS NULL
			AND (c.user_id = $2 OR n.author_id = $2)`, commentID, userID)
	if err != nil {
		return err
	}
	if rows, _ := res.RowsAffected(); rows == 0 {
		return refuse("comment not found, or you may not remove it")
	}
	return nil
}

// ===================== Reviews =====================

// HasRead reports whether a signed-in reader has opened a chapter of this story.
func (r *CommunityRepository) HasRead(ctx context.Context, userID, novelID string) bool {
	var read bool
	err := r.db.GetContext(ctx, &read,
		"SELECT EXISTS (SELECT 1 FROM reading_progress WHERE user_id = $1 AND novel_id = $2)", userID, novelID)
	return err == nil && read
}

// SaveReview stores a reader's rating of a story, or changes the one they gave before.
func (r *CommunityRepository) SaveReview(ctx context.Context, novelID, userID string, req *models.SaveReviewRequest) (*models.ReviewWithUser, error) {
	var saved struct {
		ID    string `db:"id"`
		IsNew bool   `db:"is_new"`
	}
	if err := r.db.GetContext(ctx, &saved, `
		INSERT INTO reviews (novel_id, user_id, overall_rating, body) VALUES ($1, $2, $3, COALESCE($4::text, ''))
		ON CONFLICT (novel_id, user_id) DO UPDATE SET
			overall_rating = $3, title = '', updated_at = NOW(), deleted_at = NULL,
			body = CASE WHEN $4::text IS NULL AND reviews.deleted_at IS NULL THEN reviews.body ELSE COALESCE($4::text, '') END
		RETURNING id, xmax = 0 AS is_new`, novelID, userID, req.Rating, req.Body); err != nil {
		return nil, err
	}
	r.updateNovelRating(ctx, novelID)
	if saved.IsNew {
		if _, err := r.db.ExecContext(ctx, `
			INSERT INTO notifications (user_id, actor_id, type, title, body, link)
			SELECT n.author_id, a.id, 'review', LEFT(a.display_name || ' · ' || n.title, 300),
				TRIM(REPEAT('★', $3::int) || ' ' || LEFT(COALESCE($4::text, ''), 200)), '/novel/' || n.slug || '#reviews'
			FROM novels n JOIN users a ON a.id = $2
			WHERE n.id = $1 AND n.author_id IS NOT NULL`, novelID, userID, req.Rating, req.Body); err != nil {
			log.Printf("review notification error: %v", err)
		}
	}
	return r.GetReview(ctx, saved.ID)
}

func (r *CommunityRepository) DeleteReview(ctx context.Context, novelID, userID string) error {
	_, err := r.db.ExecContext(ctx,
		"UPDATE reviews SET deleted_at = NOW() WHERE novel_id = $1 AND user_id = $2 AND deleted_at IS NULL", novelID, userID)
	if err == nil {
		r.updateNovelRating(ctx, novelID)
	}
	return err
}

// GetMyReview returns what this reader said about a story, or nil.
func (r *CommunityRepository) GetMyReview(ctx context.Context, novelID, userID string) *models.Review {
	review := &models.Review{}
	if err := r.db.GetContext(ctx, review,
		"SELECT * FROM reviews WHERE novel_id = $1 AND user_id = $2 AND deleted_at IS NULL", novelID, userID); err != nil {
		return nil
	}
	return review
}

func (r *CommunityRepository) GetReview(ctx context.Context, id string) (*models.ReviewWithUser, error) {
	review := &models.ReviewWithUser{}
	err := r.db.GetContext(ctx, review, `
		SELECT r.*, u.username, u.display_name, u.avatar_url
		FROM reviews r JOIN users u ON r.user_id = u.id
		WHERE r.id = $1 AND r.deleted_at IS NULL`, id)
	return review, err
}

func (r *CommunityRepository) GetReviewsByNovel(ctx context.Context, novelID string, page, perPage int) ([]models.ReviewWithUser, int, error) {
	offset := (page - 1) * perPage

	var total int
	err := r.db.GetContext(ctx, &total,
		"SELECT COUNT(*) FROM reviews WHERE novel_id = $1 AND deleted_at IS NULL AND hidden = FALSE", novelID)
	if err != nil {
		return nil, 0, err
	}

	reviews := []models.ReviewWithUser{}
	err = r.db.SelectContext(ctx, &reviews, `
		SELECT r.*, u.username, u.display_name, u.avatar_url
		FROM reviews r JOIN users u ON r.user_id = u.id
		WHERE r.novel_id = $1 AND r.deleted_at IS NULL AND r.hidden = FALSE
		ORDER BY r.helpful_count DESC, r.created_at DESC
		LIMIT $2 OFFSET $3`, novelID, perPage, offset)
	return reviews, total, err
}

// GetReviewsByReader lists what somebody has written about stories, newest first. Stars
// without words are left out: they tell a visitor nothing about this person's taste.
func (r *CommunityRepository) GetReviewsByReader(ctx context.Context, userID string, adult bool, limit int) ([]models.ReviewByReader, error) {
	reviews := []models.ReviewByReader{}
	err := r.db.SelectContext(ctx, &reviews, `
		SELECT r.id, r.overall_rating, r.body, r.created_at,
			n.title AS novel_title, n.slug AS novel_slug, n.author AS novel_author, n.cover_url AS novel_cover_url
		FROM reviews r JOIN novels n ON n.id = r.novel_id
		WHERE r.user_id = $1 AND r.deleted_at IS NULL AND r.hidden = FALSE AND r.body <> ''
			AND `+publicNovel+forEveryone(adult)+`
		ORDER BY r.created_at DESC, r.id LIMIT $2`, userID, limit)
	return reviews, err
}

func (r *CommunityRepository) HideComment(ctx context.Context, commentID, reason string) error {
	_, err := r.db.ExecContext(ctx,
		"UPDATE comments SET hidden = TRUE, hidden_reason = $2, updated_at = NOW() WHERE id = $1 AND deleted_at IS NULL",
		commentID, reason)
	return err
}

func (r *CommunityRepository) UnhideComment(ctx context.Context, commentID string) error {
	_, err := r.db.ExecContext(ctx,
		"UPDATE comments SET hidden = FALSE, hidden_reason = '', updated_at = NOW() WHERE id = $1",
		commentID)
	return err
}

// SetReviewHidden returns the slug of the story, whose rating changes with it.
func (r *CommunityRepository) SetReviewHidden(ctx context.Context, reviewID string, hidden bool, reason string) (string, error) {
	var story NovelRef
	err := r.db.GetContext(ctx, &story, `
		UPDATE reviews r SET hidden = $2, hidden_reason = $3, updated_at = NOW() FROM novels n
		WHERE r.id = $1 AND r.deleted_at IS NULL AND n.id = r.novel_id RETURNING n.id, n.slug`,
		reviewID, hidden, reason)
	if err != nil {
		return "", err
	}
	r.updateNovelRating(ctx, story.ID)
	return story.Slug, nil
}

// VoteReview returns how many people found the review helpful, this one included.
func (r *CommunityRepository) VoteReview(ctx context.Context, reviewID, userID string, helpful bool) (int, error) {
	_, err := r.db.ExecContext(ctx, `
		INSERT INTO review_votes (review_id, user_id, helpful)
		VALUES ($1, $2, $3)
		ON CONFLICT (user_id, review_id) DO UPDATE SET helpful = $3`,
		reviewID, userID, helpful)
	if err != nil {
		return 0, err
	}

	var count int
	err = r.db.GetContext(ctx, &count, `
		UPDATE reviews SET helpful_count = (
			SELECT COUNT(*) FROM review_votes WHERE review_id = $1 AND helpful = true
		) WHERE id = $1 RETURNING helpful_count`, reviewID)
	return count, err
}

func (r *CommunityRepository) updateNovelRating(ctx context.Context, novelID string) {
	_, err := r.db.ExecContext(ctx, `
		UPDATE novels SET rating = s.average, rating_count = s.ratings
		FROM (
			SELECT COALESCE(AVG(overall_rating), 0) AS average, COUNT(*) AS ratings
			FROM reviews WHERE novel_id = $1 AND deleted_at IS NULL AND hidden = FALSE
		) s WHERE id = $1`, novelID)
	if err != nil {
		log.Printf("error updating novel rating: %v", err)
	}
}

// ===================== Follows =====================

func (r *CommunityRepository) FollowNovel(ctx context.Context, userID, novelID string) error {
	id := uuid.New().String()
	_, err := r.db.ExecContext(ctx, `
		INSERT INTO follows (id, user_id, novel_id)
		VALUES ($1, $2, $3) ON CONFLICT DO NOTHING`,
		id, userID, novelID)
	if err != nil {
		return err
	}
	_, _ = r.db.ExecContext(ctx, `
		UPDATE novels SET follower_count = (
			SELECT COUNT(*) FROM follows WHERE novel_id = $1
		) WHERE id = $1`, novelID)
	return nil
}

func (r *CommunityRepository) UnfollowNovel(ctx context.Context, userID, novelID string) error {
	_, err := r.db.ExecContext(ctx,
		"DELETE FROM follows WHERE user_id = $1 AND novel_id = $2", userID, novelID)
	if err != nil {
		return err
	}
	_, _ = r.db.ExecContext(ctx, `
		UPDATE novels SET follower_count = (
			SELECT COUNT(*) FROM follows WHERE novel_id = $1
		) WHERE id = $1`, novelID)
	return nil
}

func (r *CommunityRepository) IsFollowing(ctx context.Context, userID, novelID string) bool {
	var count int
	err := r.db.GetContext(ctx, &count,
		"SELECT COUNT(*) FROM follows WHERE user_id = $1 AND novel_id = $2", userID, novelID)
	return err == nil && count > 0
}

func (r *CommunityRepository) GetFollowedNovels(ctx context.Context, userID string) ([]models.Novel, error) {
	novels := []models.Novel{}
	err := r.db.SelectContext(ctx, &novels, `
		SELECT n.* FROM novels n 
		JOIN follows f ON n.id = f.novel_id 
		WHERE f.user_id = $1 AND n.hidden = FALSE
		ORDER BY f.created_at DESC`, userID)
	return novels, err
}

// FollowAuthor makes a reader hear about new stories by a writer.
func (r *CommunityRepository) FollowAuthor(ctx context.Context, userID, authorID string) error {
	_, err := r.db.ExecContext(ctx,
		"INSERT INTO author_follows (user_id, author_id) VALUES ($1, $2) ON CONFLICT DO NOTHING", userID, authorID)
	return err
}

func (r *CommunityRepository) UnfollowAuthor(ctx context.Context, userID, authorID string) error {
	_, err := r.db.ExecContext(ctx, "DELETE FROM author_follows WHERE user_id = $1 AND author_id = $2", userID, authorID)
	return err
}

func (r *CommunityRepository) IsFollowingAuthor(ctx context.Context, userID, authorID string) bool {
	var following bool
	err := r.db.GetContext(ctx, &following,
		"SELECT EXISTS (SELECT 1 FROM author_follows WHERE user_id = $1 AND author_id = $2)", userID, authorID)
	return err == nil && following
}

// GetFollowedAuthors lists the writers a reader follows, by name.
func (r *CommunityRepository) GetFollowedAuthors(ctx context.Context, userID string) ([]FollowedAuthor, error) {
	authors := []FollowedAuthor{}
	err := r.db.SelectContext(ctx, &authors, `
		SELECT u.username, u.display_name, u.avatar_url FROM author_follows af JOIN users u ON u.id = af.author_id
		WHERE af.user_id = $1 AND u.deleted_at IS NULL ORDER BY LOWER(u.display_name)`, userID)
	return authors, err
}

type FollowedAuthor struct {
	Username    string `json:"username" db:"username"`
	DisplayName string `json:"display_name" db:"display_name"`
	AvatarURL   string `json:"avatar_url" db:"avatar_url"`
}

// ===================== Notifications =====================

func (r *CommunityRepository) GetNotifications(ctx context.Context, userID string, limit int) ([]models.Notification, error) {
	notifs := []models.Notification{}
	err := r.db.SelectContext(ctx, &notifs, `
		SELECT * FROM notifications WHERE user_id = $1
		ORDER BY created_at DESC LIMIT $2`, userID, limit)
	return notifs, err
}

func (r *CommunityRepository) MarkNotificationsRead(ctx context.Context, userID string) error {
	_, err := r.db.ExecContext(ctx,
		"UPDATE notifications SET is_read = true WHERE user_id = $1 AND is_read = false", userID)
	return err
}

func (r *CommunityRepository) GetUnreadCount(ctx context.Context, userID string) (int, error) {
	var count int
	err := r.db.GetContext(ctx, &count,
		"SELECT COUNT(*) FROM notifications WHERE user_id = $1 AND is_read = false", userID)
	return count, err
}

// ===================== Reading Progress =====================

// Reading only moves forward: opening chapter 3 again to look something up, or from a
// notification, must not make someone lose their place in chapter 40.
const progressUpsert = `
	INSERT INTO reading_progress (user_id, novel_id, chapter_number, scroll_position, updated_at, finished_at)
	SELECT $1::uuid, n.id, $3::int, $4::numeric, $5::timestamptz, CASE WHEN $4::numeric >= 90 AND $3::int >= (
		SELECT MAX(chapter_number) FROM chapters WHERE novel_id = n.id AND status = 'published') THEN $5::timestamptz END
	FROM novels n WHERE n.id = $2::uuid
	ON CONFLICT (user_id, novel_id) DO UPDATE SET
		scroll_position = CASE WHEN EXCLUDED.chapter_number >= reading_progress.chapter_number
			THEN EXCLUDED.scroll_position ELSE reading_progress.scroll_position END,
		chapter_number = GREATEST(reading_progress.chapter_number, EXCLUDED.chapter_number),
		finished_at = COALESCE(EXCLUDED.finished_at, reading_progress.finished_at),
		updated_at = GREATEST(reading_progress.updated_at, EXCLUDED.updated_at)`

func (r *CommunityRepository) UpdateReadingProgress(ctx context.Context, userID, novelID string, req *models.UpdateProgressRequest) error {
	if _, err := r.db.ExecContext(ctx, progressUpsert,
		userID, novelID, req.ChapterNumber, req.ScrollPosition, time.Now()); err != nil {
		return err
	}
	_, err := r.db.ExecContext(ctx, `
		INSERT INTO reading_days (user_id, day) VALUES ($1, `+colomboToday+`)
		ON CONFLICT DO NOTHING`, userID)
	return err
}

// ImportProgress adds what someone read on this device before signing in.
func (r *CommunityRepository) ImportProgress(ctx context.Context, userID string, items []models.ProgressImport) error {
	tx, err := r.db.BeginTxx(ctx, nil)
	if err != nil {
		return err
	}
	defer tx.Rollback()
	for _, item := range items {
		var novelID string
		if err := tx.GetContext(ctx, &novelID,
			"SELECT id FROM novels WHERE slug = $1 AND hidden = FALSE", item.Slug); err != nil {
			if errors.Is(err, sql.ErrNoRows) {
				continue // the story is gone
			}
			return err
		}
		at := item.UpdatedAt
		if now := time.Now(); at.IsZero() || at.After(now) {
			at = now
		}
		if _, err := tx.ExecContext(ctx, progressUpsert, userID, novelID, item.ChapterNumber, item.ScrollPosition, at); err != nil {
			return err
		}
	}
	return tx.Commit()
}

// ForgetProgress takes a story off the reading list.
func (r *CommunityRepository) ForgetProgress(ctx context.Context, userID, novelID string) error {
	_, err := r.db.ExecContext(ctx, "DELETE FROM reading_progress WHERE user_id = $1 AND novel_id = $2", userID, novelID)
	return err
}

// A story is finished when its writer completed it and its last chapter was read to
// the end. If the writer adds another chapter, it is unread again. A place in a chapter
// that the writer has taken away since moves to the one before.
const progressQuery = `
	SELECT rp.id, rp.user_id, rp.novel_id, n.slug AS novel_slug, n.title AS novel_title, n.author AS novel_author,
	       n.language AS novel_language, n.status AS novel_status, n.cover_url AS novel_cover_url, n.chapter_count,
	       c.unread AS unread_chapters, c.place AS chapter_number, rp.scroll_position, rp.updated_at,
	       (rp.finished_at IS NOT NULL AND n.status = 'completed' AND c.unread = 0) AS finished
	FROM reading_progress rp
	JOIN novels n ON rp.novel_id = n.id AND ` + publicNovel + `
	CROSS JOIN LATERAL (
		SELECT COUNT(*) FILTER (WHERE chapter_number > rp.chapter_number) AS unread,
		       COALESCE(MAX(chapter_number) FILTER (WHERE chapter_number <= rp.chapter_number), MIN(chapter_number)) AS place
		FROM chapters WHERE novel_id = n.id AND status = 'published'
	) c
	WHERE rp.user_id = $1`

func (r *CommunityRepository) GetReadingProgress(ctx context.Context, userID, novelID string) (*models.ReadingProgress, error) {
	progress := &models.ReadingProgress{}
	err := r.db.GetContext(ctx, progress, progressQuery+" AND rp.novel_id = $2", userID, novelID)
	return progress, err
}

func (r *CommunityRepository) GetAllReadingProgress(ctx context.Context, userID string) ([]models.ReadingProgress, error) {
	progress := []models.ReadingProgress{}
	err := r.db.SelectContext(ctx, &progress, progressQuery+" ORDER BY rp.updated_at DESC LIMIT 200", userID)
	return progress, err
}

// GetReadingStreak counts consecutive reading days. A streak survives until the end
// of the day after the last read, so checking in the morning never shows zero.
func (r *CommunityRepository) GetReadingStreak(ctx context.Context, userID string) (models.ReadingStreak, error) {
	var daysAgo []int
	err := r.db.SelectContext(ctx, &daysAgo,
		"SELECT "+colomboToday+" - day FROM reading_days WHERE user_id = $1 ORDER BY day DESC", userID)
	if err != nil {
		return models.ReadingStreak{}, err
	}
	return computeStreak(daysAgo), nil
}

// computeStreak takes reading days as "days ago", most recent first.
func computeStreak(daysAgo []int) models.ReadingStreak {
	streak := models.ReadingStreak{TotalDays: len(daysAgo)}
	if len(daysAgo) == 0 {
		return streak
	}
	streak.ReadToday = daysAgo[0] == 0
	run, inCurrent := 0, daysAgo[0] <= 1
	for i, day := range daysAgo {
		if i > 0 && day != daysAgo[i-1]+1 {
			run, inCurrent = 0, false
		}
		run++
		if run > streak.Longest {
			streak.Longest = run
		}
		if inCurrent {
			streak.Current = run
		}
	}
	return streak
}
