package repository

import (
	"context"
	"fmt"

	"aetha-backend/internal/models"

	"github.com/jmoiron/sqlx"
)

// LibraryRepository holds the shelves readers make for themselves.
type LibraryRepository struct {
	db *sqlx.DB
}

func NewLibraryRepository(db *sqlx.DB) *LibraryRepository {
	return &LibraryRepository{db: db}
}

const (
	// ReadLater is how the built-in list is addressed, so that the first tap on
	// "Save" needs no list to exist yet.
	ReadLater = "later"

	maxLists       = 50
	maxListStories = 500
)

// GetLists returns a reader's lists, "Read later" first. With a novel ID it also
// says which of them contain that story.
func (r *LibraryRepository) GetLists(ctx context.Context, userID, novelID string) ([]models.ReadingList, error) {
	lists := []models.ReadingList{}
	err := r.db.SelectContext(ctx, &lists, `
		SELECT l.*, (
				SELECT COUNT(*) FROM reading_list_items i JOIN novels n ON n.id = i.novel_id
				WHERE i.list_id = l.id AND `+publicNovel+`) AS count,
			EXISTS (SELECT 1 FROM reading_list_items i WHERE i.list_id = l.id AND i.novel_id = NULLIF($2, '')::uuid) AS has
		FROM reading_lists l WHERE l.user_id = $1
		ORDER BY (l.name = '') DESC, LOWER(l.name)`, userID, novelID)
	if err == nil && (len(lists) == 0 || lists[0].Name != "") {
		lists = append([]models.ReadingList{{ID: ReadLater}}, lists...)
	}
	return lists, err
}

func (r *LibraryRepository) CreateList(ctx context.Context, userID, name string) (*models.ReadingList, error) {
	list := &models.ReadingList{}
	err := r.db.GetContext(ctx, list, `
		INSERT INTO reading_lists (user_id, name)
		SELECT $1, $2 WHERE (SELECT COUNT(*) FROM reading_lists WHERE user_id = $1) < $3
		RETURNING *`, userID, name, maxLists)
	if err != nil {
		return nil, notFound(err, fmt.Sprintf("you can have at most %d lists", maxLists))
	}
	return list, nil
}

// UpdateList renames a list or changes who may see it. "Read later" stays private.
func (r *LibraryRepository) UpdateList(ctx context.Context, userID, listID, name string, public bool) error {
	res, err := r.db.ExecContext(ctx, `
		UPDATE reading_lists SET name = $3, is_public = $4
		WHERE id::text = $2 AND user_id = $1 AND name <> ''`, userID, listID, name, public)
	return oneRow(res, err, "list not found")
}

func (r *LibraryRepository) DeleteList(ctx context.Context, userID, listID string) error {
	res, err := r.db.ExecContext(ctx,
		"DELETE FROM reading_lists WHERE id::text = $2 AND user_id = $1 AND name <> ''", userID, listID)
	return oneRow(res, err, "list not found")
}

// ownList returns the ID of one of the reader's lists, making "Read later" on demand.
func (r *LibraryRepository) ownList(ctx context.Context, userID, listID string) (string, error) {
	if listID == ReadLater {
		if _, err := r.db.ExecContext(ctx,
			"INSERT INTO reading_lists (user_id) VALUES ($1) ON CONFLICT DO NOTHING", userID); err != nil {
			return "", err
		}
	}
	var id string
	err := r.db.GetContext(ctx, &id, `
		SELECT id FROM reading_lists WHERE user_id = $1
			AND CASE WHEN $2 = '`+ReadLater+`' THEN name = '' ELSE id::text = $2 END`, userID, listID)
	if err != nil {
		return "", notFound(err, "list not found")
	}
	return id, nil
}

func (r *LibraryRepository) AddToList(ctx context.Context, userID, listID, novelID string) error {
	id, err := r.ownList(ctx, userID, listID)
	if err != nil {
		return err
	}
	var count int
	if err := r.db.GetContext(ctx, &count, "SELECT COUNT(*) FROM reading_list_items WHERE list_id = $1", id); err != nil {
		return err
	}
	if count >= maxListStories {
		return refuse("a list can hold at most %d stories", maxListStories)
	}
	_, err = r.db.ExecContext(ctx,
		"INSERT INTO reading_list_items (list_id, novel_id) VALUES ($1, $2) ON CONFLICT DO NOTHING", id, novelID)
	return err
}

func (r *LibraryRepository) RemoveFromList(ctx context.Context, userID, listID, novelID string) error {
	id, err := r.ownList(ctx, userID, listID)
	if err != nil {
		return err
	}
	_, err = r.db.ExecContext(ctx, "DELETE FROM reading_list_items WHERE list_id = $1 AND novel_id = $2", id, novelID)
	return err
}

// ListPage is a list with its owner and stories, newest addition first.
type ListPage struct {
	models.ReadingList
	OwnerID       string         `json:"owner_id" db:"owner_id"`
	OwnerName     string         `json:"owner_name" db:"owner_name"`
	OwnerUsername string         `json:"owner_username" db:"owner_username"`
	Mine          bool           `json:"mine" db:"mine"`
	Novels        []models.Novel `json:"novels" db:"-"`
}

// GetList returns a list its owner made public, or one of the viewer's own.
func (r *LibraryRepository) GetList(ctx context.Context, listID, viewerID string, adult bool) (*ListPage, error) {
	page := &ListPage{Novels: []models.Novel{}}
	if err := r.db.GetContext(ctx, page, `
		SELECT l.*, u.id AS owner_id, u.display_name AS owner_name, u.username AS owner_username, u.id::text = $2 AS mine
		FROM reading_lists l JOIN users u ON u.id = l.user_id
		WHERE l.user_id::text = $2 AND CASE WHEN $1 = '`+ReadLater+`' THEN l.name = '' ELSE l.id::text = $1 END
			OR l.id::text = $1 AND l.is_public AND u.deleted_at IS NULL AND u.suspended_at IS NULL`, listID, viewerID); err != nil {
		if listID == ReadLater && viewerID != "" {
			page.ID, page.Mine = ReadLater, true
			return page, nil // nothing saved yet
		}
		return nil, err
	}
	err := r.db.SelectContext(ctx, &page.Novels, `
		SELECT n.* FROM reading_list_items i JOIN novels n ON n.id = i.novel_id
		WHERE i.list_id = $1 AND `+publicNovel+forEveryone(adult || page.Mine)+`
		ORDER BY i.added_at DESC`, page.ID)
	page.Count = len(page.Novels)
	return page, err
}

// GetPublicLists returns the lists a reader shows on their profile, each with the covers of
// its newest stories.
func (r *LibraryRepository) GetPublicLists(ctx context.Context, userID string) ([]models.ReadingList, error) {
	lists := []models.ReadingList{}
	err := r.db.SelectContext(ctx, &lists, `
		SELECT * FROM (
			SELECT l.*, (
				SELECT COUNT(*) FROM reading_list_items i JOIN novels n ON n.id = i.novel_id
				WHERE i.list_id = l.id AND `+publicNovel+` AND n.adult = FALSE) AS count, (
				SELECT json_agg(newest) FROM (
					SELECT n.title, n.author, n.cover_url FROM reading_list_items i JOIN novels n ON n.id = i.novel_id
					WHERE i.list_id = l.id AND `+publicNovel+` AND n.adult = FALSE
					ORDER BY i.added_at DESC, n.id LIMIT 3) newest) AS covers
			FROM reading_lists l WHERE l.user_id = $1 AND l.is_public
		) s WHERE count > 0 ORDER BY LOWER(name)`, userID)
	return lists, err
}
