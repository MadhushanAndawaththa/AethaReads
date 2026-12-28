package database

import (
	_ "embed"
	"encoding/json"
	"fmt"
	"log"
	"time"

	"aetha-backend/internal/content"
	"aetha-backend/internal/phonetic"
	"aetha-backend/internal/repository"

	"github.com/google/uuid"
	"github.com/jmoiron/sqlx"
	"github.com/lib/pq"
	"golang.org/x/crypto/bcrypt"
)

//go:embed demo/works.json
var demoWorks []byte

const (
	demoPassword      = "aetha-demo-password"
	finishedChallenge = "00000000-0000-4000-8000-000000000001"
)

type demoWork struct {
	Title, Description, Language, Type, Status string
	Genres, Tags                               []string
	Featured                                   bool
	Views                                      int64
	Chapters                                   []struct{ Title, Body, Note string }
}

// SeedDemo fills an empty database with sample stories, two accounts and two
// challenges for local development. Production refuses to start with it enabled.
func SeedDemo(db *sqlx.DB) {
	var count int
	if err := db.Get(&count, "SELECT COUNT(*) FROM novels"); err != nil {
		log.Fatalf("demo seed: %v", err)
	}
	if count > 0 {
		return
	}
	tx, err := db.Beginx()
	if err != nil {
		log.Fatalf("demo seed: %v", err)
	}
	defer tx.Rollback()
	if err := seedDemo(tx); err != nil {
		log.Fatalf("demo seed: %v", err)
	}
	if err := tx.Commit(); err != nil {
		log.Fatalf("demo seed: %v", err)
	}
	log.Printf("demo content added. Sign in as writer@aetha.local or admin@aetha.local, password %s", demoPassword)
}

func seedDemo(tx *sqlx.Tx) error {
	var works []demoWork
	if err := json.Unmarshal(demoWorks, &works); err != nil {
		return err
	}
	hash, err := bcrypt.GenerateFromPassword([]byte(demoPassword), bcrypt.DefaultCost)
	if err != nil {
		return err
	}
	users := map[string]string{}
	for _, u := range [][3]string{{"writer", "author", "Aetha Demo Writer"}, {"admin", "admin", "Aetha Editor"}} {
		id := uuid.NewString()
		users[u[0]] = id
		if _, err := tx.Exec(`INSERT INTO users (id, username, email, password_hash, display_name, role, email_verified)
			VALUES ($1, $2, $3, $4, $5, $6, TRUE)`, id, "demo_"+u[0], u[0]+"@aetha.local", string(hash), u[2], u[1]); err != nil {
			return fmt.Errorf("user: %w", err)
		}
		if _, err := tx.Exec("INSERT INTO author_profiles (user_id) VALUES ($1)", id); err != nil {
			return fmt.Errorf("author profile: %w", err)
		}
	}

	now, byTitle := time.Now(), map[string]string{}
	for i, work := range works {
		novelID := uuid.NewString()
		first := now.AddDate(0, 0, 3*i-24)
		latest := now.Add(-time.Duration(i*7+1) * time.Hour)
		if len(work.Chapters) == 1 {
			first = latest
		}
		novelSlug := phonetic.Address(work.Title, 60) + "-" + novelID[:6]
		byTitle[work.Title] = novelID
		if _, err := tx.Exec(`INSERT INTO novels (id, title, slug, author, author_id, description, status, language, novel_type, tags, featured, views, year, first_published_at)
			VALUES ($1, $2, $3, 'Aetha Demo Writer', $4, $5, $6, $7, $8, $9, $10, $11, $12, $13)`,
			novelID, work.Title, novelSlug, users["writer"], work.Description, work.Status, work.Language, work.Type,
			pq.StringArray(work.Tags), work.Featured, work.Views, now.Year(), first); err != nil {
			return fmt.Errorf("novel %s: %w", work.Title, err)
		}
		if _, err := tx.Exec("INSERT INTO novel_genres (novel_id, genre_id) SELECT $1, id FROM genres WHERE slug = ANY($2)",
			novelID, pq.StringArray(work.Genres)); err != nil {
			return err
		}
		// Reads spread over the last weeks, with a wave so that the chart looks alive.
		if _, err := tx.Exec(`
			WITH days AS (
				SELECT day::date, 3 + 2 * SIN(EXTRACT(DOY FROM day) * 0.9) AS weight
				FROM generate_series(($2::timestamptz AT TIME ZONE 'Asia/Colombo')::date, (NOW() AT TIME ZONE 'Asia/Colombo')::date, INTERVAL '1 day') day
			)
			INSERT INTO novel_daily_views (novel_id, day, views)
			SELECT $1, day, ROUND($3 * weight / (SELECT SUM(weight) FROM days)) FROM days`, novelID, first, work.Views); err != nil {
			return fmt.Errorf("daily views: %w", err)
		}
		n := len(work.Chapters)
		for j, chapter := range work.Chapters {
			at := latest
			if n > 1 {
				at = first.Add(latest.Sub(first) * time.Duration(j) / time.Duration(n-1))
			}
			// Fewer people read each next chapter: n+1 parts, then n, and so on.
			views := work.Views * int64(n+1-j) / int64(n*(n+3)/2)
			chapterID := uuid.NewString()
			if _, err := tx.Exec(`INSERT INTO chapters (id, novel_id, chapter_number, title, content, content_md, author_note, word_count, views, like_count, status, published_at, created_at, notified_at)
				VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, 'published', $11, $11, $11)`,
				chapterID, novelID, j+1, chapter.Title, content.Render(chapter.Body), chapter.Body, chapter.Note,
				content.WordCount(chapter.Body), views, views/12, at); err != nil {
				return fmt.Errorf("chapter: %w", err)
			}
			if _, err := tx.Exec("INSERT INTO chapter_likes (chapter_id, reader) SELECT $1, 'g:demo' || i FROM generate_series(1, $2::int) i",
				chapterID, views/12); err != nil {
				return fmt.Errorf("hearts: %w", err)
			}
		}
		if _, err := tx.Exec(`UPDATE novels SET last_chapter_at = $2, opening = `+repository.NovelOpening+`,
			chapter_count = (SELECT COUNT(*) FROM chapters WHERE novel_id = $1),
			word_count = (SELECT COALESCE(SUM(word_count), 0) FROM chapters WHERE novel_id = $1)
			WHERE id = $1`, novelID, latest); err != nil {
			return err
		}
	}

	if _, err := tx.Exec(`INSERT INTO challenges (id, slug, title, description, starts_at, ends_at, created_by) VALUES
		($2, 'one-night-stories', 'One Night Stories', 'A complete story that happens in a single night.',
		NOW() - INTERVAL '40 days', NOW() - INTERVAL '5 days', $1)`, users["admin"], finishedChallenge); err != nil {
		return err
	}
	for place, title := range []string{"අන්තිම බස් එක", "The Last Train to Badulla"} {
		if _, err := tx.Exec("INSERT INTO challenge_entries (challenge_id, novel_id, place) VALUES ($1, $2, $3)",
			finishedChallenge, byTitle[title], place+1); err != nil {
			return fmt.Errorf("winner %s: %w", title, err)
		}
	}
	_, err = tx.Exec(`INSERT INTO challenges (slug, title, description, min_words, starts_at, ends_at, created_by) VALUES
		('one-bus-ride-stories', 'One Bus Ride Stories',
		'Write a complete story that can be read on one bus ride. Any language, any genre. Set it somewhere you know.',
		100, NOW() - INTERVAL '2 days', NOW() + INTERVAL '28 days', $1)`, users["admin"])
	return err
}
