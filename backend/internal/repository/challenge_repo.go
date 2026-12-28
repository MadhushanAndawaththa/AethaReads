package repository

import (
	"context"
	"strings"

	"aetha-backend/internal/models"

	"github.com/google/uuid"
	"github.com/jmoiron/sqlx"
)

type ChallengeRepository struct {
	db *sqlx.DB
}

func NewChallengeRepository(db *sqlx.DB) *ChallengeRepository {
	return &ChallengeRepository{db: db}
}

// suits is the condition for a story n to be right for a challenge c.
const suits = `n.hidden = FALSE AND n.adult = FALSE AND (c.language = '' OR n.language IN (c.language, 'bilingual'))`

// takesPart is the condition for an entry to count. People enter a text while they write it:
// it takes part once it is out and long enough, if it came out in time.
const takesPart = suits + ` AND n.chapter_count > 0 AND n.word_count >= c.min_words AND n.first_published_at <= c.ends_at`

const challengeSelect = `
	SELECT c.*, (
		SELECT COUNT(*) FROM challenge_entries e JOIN novels n ON n.id = e.novel_id
		WHERE e.challenge_id = c.id AND ` + takesPart + `) AS entry_count
	FROM challenges c`

// List returns running challenges first, then upcoming, then finished ones, and among each of
// them those in Tamil last, like the lists of stories.
func (r *ChallengeRepository) List(ctx context.Context) ([]models.Challenge, error) {
	challenges := []models.Challenge{}
	err := r.db.SelectContext(ctx, &challenges, challengeSelect+`
		ORDER BY CASE WHEN NOW() BETWEEN c.starts_at AND c.ends_at THEN 0 WHEN NOW() < c.starts_at THEN 1 ELSE 2 END,
			(c.language = 'ta'), c.ends_at DESC
		LIMIT 100`)
	return challenges, err
}

func (r *ChallengeRepository) GetBySlug(ctx context.Context, slug string) (*models.Challenge, error) {
	challenge := &models.Challenge{}
	err := r.db.GetContext(ctx, challenge, challengeSelect+" WHERE c.slug = $1", slug)
	return challenge, err
}

// GetEntries lists the winners first, then the newest entries.
func (r *ChallengeRepository) GetEntries(ctx context.Context, challengeID string) ([]models.ChallengeEntry, error) {
	entries := []models.ChallengeEntry{}
	err := r.db.SelectContext(ctx, &entries, `
		SELECT n.*, e.place FROM challenges c JOIN challenge_entries e ON e.challenge_id = c.id JOIN novels n ON n.id = e.novel_id
		WHERE c.id = $1 AND `+takesPart+`
		ORDER BY e.place NULLS LAST, e.created_at DESC LIMIT 200`, challengeID)
	return entries, err
}

// GetWorks lists the stories of a writer that are in a challenge, and those that could be.
func (r *ChallengeRepository) GetWorks(ctx context.Context, slug, authorID string) ([]models.ChallengeWork, error) {
	works := []models.ChallengeWork{}
	err := r.db.SelectContext(ctx, &works, `
		SELECT n.id, n.title, n.chapter_count, n.word_count, e.novel_id IS NOT NULL AS entered
		FROM challenges c JOIN novels n ON n.author_id = $2
		LEFT JOIN challenge_entries e ON e.challenge_id = c.id AND e.novel_id = n.id
		WHERE c.slug = $1 AND `+suits+` AND (e.novel_id IS NOT NULL OR (n.chapter_count > 0 AND n.word_count >= c.min_words))
		ORDER BY entered DESC, n.last_chapter_at DESC NULLS FIRST`, slug, authorID)
	return works, err
}

// OpenFor finds the challenge that a story is entered in and that is still running. It is nil
// if there is none.
func (r *ChallengeRepository) OpenFor(ctx context.Context, novelID string) (*models.Challenge, error) {
	challenge := &models.Challenge{}
	err := r.db.GetContext(ctx, challenge, challengeSelect+`
		WHERE c.ends_at > NOW() AND c.id IN (SELECT challenge_id FROM challenge_entries WHERE novel_id = $1)
		ORDER BY c.ends_at LIMIT 1`, novelID)
	if IsNotFound(err) {
		return nil, nil
	}
	return challenge, err
}

// SetWinners stores first, second and third place, and tells the writers who won
// one for the first time. An empty novel ID leaves a place open. It returns the
// slugs of the stories whose pages change.
func (r *ChallengeRepository) SetWinners(ctx context.Context, challengeID string, novelIDs []string) ([]string, error) {
	tx, err := r.db.BeginTxx(ctx, nil)
	if err != nil {
		return nil, err
	}
	defer tx.Rollback()

	var over bool
	if err := tx.GetContext(ctx, &over, "SELECT ends_at < NOW() FROM challenges WHERE id = $1 FOR UPDATE", challengeID); err != nil {
		return nil, notFound(err, "challenge not found")
	}
	if !over {
		return nil, refuse("people can still enter this challenge; choose the winners when it has ended")
	}

	var before []struct {
		NovelID string `db:"novel_id"`
		Slug    string `db:"slug"`
	}
	if err := tx.SelectContext(ctx, &before, `
		SELECT e.novel_id, n.slug FROM challenge_entries e JOIN novels n ON n.id = e.novel_id
		WHERE e.challenge_id = $1 AND e.place IS NOT NULL`, challengeID); err != nil {
		return nil, err
	}
	hadPlace, slugs := map[string]bool{}, []string{}
	for _, row := range before {
		hadPlace[row.NovelID] = true
		slugs = append(slugs, row.Slug)
	}
	if _, err := tx.ExecContext(ctx, "UPDATE challenge_entries SET place = NULL WHERE challenge_id = $1", challengeID); err != nil {
		return nil, err
	}
	for i, novelID := range novelIDs {
		if novelID == "" {
			continue
		}
		var slug string
		if err := tx.GetContext(ctx, &slug, `
			UPDATE challenge_entries e SET place = $3 FROM novels n
			WHERE e.challenge_id = $1 AND e.novel_id = $2 AND n.id = e.novel_id AND e.place IS NULL
			RETURNING n.slug`, challengeID, novelID, i+1); err != nil {
			return nil, notFound(err, "choose a different entry of this challenge for each place")
		}
		slugs = append(slugs, slug)
		if hadPlace[novelID] {
			continue
		}
		if _, err := tx.ExecContext(ctx, `
			INSERT INTO notifications (user_id, type, title, body, link)
			SELECT n.author_id, 'award', LEFT(c.title, 300), LEFT(n.title, 500), '/challenges/' || c.slug
			FROM challenges c JOIN novels n ON n.id = $2
			WHERE c.id = $1 AND n.author_id IS NOT NULL`, challengeID, novelID); err != nil {
			return nil, err
		}
	}
	return slugs, tx.Commit()
}

func (r *ChallengeRepository) Create(ctx context.Context, adminID string, req *models.ChallengeRequest) (*models.Challenge, error) {
	id := uuid.New().String()
	challengeSlug := storyAddress(req.Title, id[:6])
	if _, err := r.db.ExecContext(ctx, `
		INSERT INTO challenges (id, slug, title, description, language, min_words, starts_at, ends_at, created_by)
		VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)`,
		id, challengeSlug, req.Title, req.Description, req.Language, req.MinWords, req.StartsAt, req.EndsAt, adminID); err != nil {
		return nil, err
	}
	return r.GetBySlug(ctx, challengeSlug)
}

// Delete returns the title, for the history.
func (r *ChallengeRepository) Delete(ctx context.Context, id string) (string, error) {
	var title string
	err := r.db.GetContext(ctx, &title, "DELETE FROM challenges WHERE id = $1 RETURNING title", id)
	return title, err
}

// Why a story cannot be entered. The site says these in the language of the reader.
const (
	EntryAdult    = Refusal("challenges are for readers of every age, so stories with the sexual content warning cannot take part")
	EntryLanguage = Refusal("this challenge is for stories in another language")
	EntryClosed   = Refusal("this challenge is not open for entries")
)

// Enter takes a story into a challenge, also one that is not published or not long enough yet.
// What it still lacks then is in takesPart.
func (r *ChallengeRepository) Enter(ctx context.Context, challenge *models.Challenge, novelID, authorID string) error {
	novel := &models.Novel{}
	if err := r.db.GetContext(ctx, novel, "SELECT * FROM novels WHERE id = $1 AND author_id = $2 AND hidden = FALSE", novelID, authorID); err != nil {
		return notFound(err, "choose one of your own stories")
	}
	if novel.Adult {
		return EntryAdult
	}
	if challenge.Language != "" && novel.Language != challenge.Language && novel.Language != "bilingual" {
		return EntryLanguage
	}
	var open bool
	if err := r.db.GetContext(ctx, &open, "SELECT NOW() BETWEEN starts_at AND ends_at FROM challenges WHERE id = $1", challenge.ID); err != nil {
		return err
	}
	if !open {
		return EntryClosed
	}
	_, err := r.db.ExecContext(ctx,
		"INSERT INTO challenge_entries (challenge_id, novel_id) VALUES ($1, $2) ON CONFLICT DO NOTHING", challenge.ID, novelID)
	return err
}

// NormalizeChallengeLanguage maps "any" style input to the open-to-all value.
func NormalizeChallengeLanguage(language string) string {
	switch language = strings.ToLower(strings.TrimSpace(language)); language {
	case "si", "ta", "en":
		return language
	default:
		return ""
	}
}
