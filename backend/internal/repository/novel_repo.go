package repository

import (
	"context"
	"strconv"
	"strings"

	"aetha-backend/internal/models"
	"aetha-backend/internal/phonetic"

	"github.com/jmoiron/sqlx"
	"github.com/lib/pq"
)

// colomboToday is the current calendar day in Sri Lanka, whatever the server's zone.
const colomboToday = "(NOW() AT TIME ZONE 'Asia/Colombo')::date"

type NovelRepository struct {
	db *sqlx.DB
}

func NewNovelRepository(db *sqlx.DB) *NovelRepository {
	return &NovelRepository{db: db}
}

// publicNovel is the condition for a novel to be visible to readers: at least
// one published chapter and not taken down by a moderator.
const publicNovel = "n.hidden = FALSE AND n.chapter_count > 0"

// forEveryone leaves out stories for adults, unless the visitor asked for them.
func forEveryone(adult bool) string {
	if adult {
		return ""
	}
	return " AND n.adult = FALSE"
}

// tamilLast orders lists that mix languages: stories in Tamil come after the others. Whoever
// chooses Tamil gets a list of its own instead. Rankings do without this rule, because they
// go by the number of reads.
const tamilLast = "(n.language = 'ta')"

// bestRated puts a story with one five-star rating below one with twenty ratings
// of 4.6: every story starts out with five imaginary ratings of 3.5.
const bestRated = "(n.rating_count > 0) DESC, (n.rating * n.rating_count + 3.5 * 5) / (n.rating_count + 5) DESC, n.follower_count DESC"

// Reading-length bands in words. Short reads fit into a bus ride.
const (
	shortReadMaxWords  = 15000
	mediumReadMaxWords = 60000
)

func (r *NovelRepository) GetAll(ctx context.Context, f models.NovelFilter) ([]models.Novel, int, error) {
	where := "WHERE " + publicNovel + forEveryone(f.Adult)
	args := []any{}
	add := func(clause string, value any) {
		args = append(args, value)
		where += " AND " + strings.ReplaceAll(clause, "?", "$"+strconv.Itoa(len(args)))
	}

	if f.Status != "" && f.Status != "all" {
		add("n.status = ?", f.Status)
	}
	if f.Language != "" {
		add("n.language IN (?, 'bilingual')", f.Language)
	}
	switch f.Type {
	case "", "all":
	case "prose": // everything except poems
		where += " AND n.novel_type <> 'poetry'"
	default:
		add("n.novel_type = ?", f.Type)
	}
	if f.Tag != "" {
		add("n.tags @> ARRAY[?]::text[]", f.Tag)
	}
	if f.Genre != "" {
		add("EXISTS (SELECT 1 FROM novel_genres ng JOIN genres g ON g.id = ng.genre_id WHERE ng.novel_id = n.id AND g.slug = ?)", f.Genre)
	}
	if f.Featured {
		where += " AND n.featured = TRUE"
	}
	switch f.Length {
	case "short":
		add("n.word_count <= ?", shortReadMaxWords)
	case "medium":
		add("n.word_count > ?", shortReadMaxWords)
		add("n.word_count <= ?", mediumReadMaxWords)
	case "long":
		add("n.word_count > ?", mediumReadMaxWords)
	}

	var total int
	if err := r.db.GetContext(ctx, &total, "SELECT COUNT(*) FROM novels n "+where, args...); err != nil {
		return nil, 0, err
	}

	orderBy := "n.last_chapter_at DESC NULLS LAST"
	switch f.Sort {
	case "popular":
		orderBy = "n.views DESC"
	case "rating":
		orderBy = bestRated
	case "followers":
		orderBy = "n.follower_count DESC"
	case "chapters":
		orderBy = "n.chapter_count DESC"
	case "title":
		orderBy = "n.title ASC"
	case "newest":
		orderBy = "n.first_published_at DESC NULLS LAST"
	}
	if f.Language == "" {
		orderBy = tamilLast + ", " + orderBy
	}

	args = append(args, f.PerPage, (f.Page-1)*f.PerPage)
	query := "SELECT n.* FROM novels n " + where + " ORDER BY " + orderBy + ", n.id" +
		" LIMIT $" + strconv.Itoa(len(args)-1) + " OFFSET $" + strconv.Itoa(len(args))

	novels := []models.Novel{}
	if err := r.db.SelectContext(ctx, &novels, query, args...); err != nil {
		return nil, 0, err
	}
	return novels, total, nil
}

// GetBySlug returns a novel readers may open. Taken-down novels are not found.
func (r *NovelRepository) GetBySlug(ctx context.Context, slug string) (*models.Novel, error) {
	novel := &models.Novel{}
	err := r.db.GetContext(ctx, novel, `
		SELECT n.*, COALESCE(u.username, '') AS author_username, COALESCE(u.avatar_url, '') AS author_avatar,
			LEFT(COALESCE(u.bio, ''), 300) AS author_bio, COALESCE(ap.support_url, '') AS support_url, (
				SELECT COUNT(*) FROM novels o WHERE o.author_id = n.author_id AND o.id <> n.id
					AND o.hidden = FALSE AND o.chapter_count > 0 AND o.adult = FALSE) AS author_others
		FROM novels n
		LEFT JOIN users u ON u.id = n.author_id
		LEFT JOIN author_profiles ap ON ap.user_id = n.author_id
		WHERE n.slug = $1 AND n.hidden = FALSE`, slug)
	if err != nil {
		return nil, err
	}
	return novel, nil
}

// inLanguage keeps the stories that readers of a language can read. Those that mix two
// languages belong to both. "" stands for all languages.
const inLanguage = " AND ($1 = '' OR n.language IN ($1, 'bilingual'))"

// GetUpdates lists novels by their newest chapter, one row per novel.
func (r *NovelRepository) GetUpdates(ctx context.Context, language string, adult bool, page, perPage int) ([]models.NovelUpdate, error) {
	updates := []models.NovelUpdate{}
	err := r.db.SelectContext(ctx, &updates, `
		SELECT n.*, c.chapter_number AS latest_chapter_number, c.title AS latest_chapter_title
		FROM novels n
		JOIN LATERAL (
			SELECT chapter_number, title FROM chapters
			WHERE novel_id = n.id AND status = 'published'
			ORDER BY published_at DESC NULLS LAST, chapter_number DESC LIMIT 1
		) c ON TRUE
		WHERE `+publicNovel+forEveryone(adult)+inLanguage+`
		ORDER BY ($1 = '' AND `+tamilLast+`), n.last_chapter_at DESC NULLS LAST, n.id
		LIMIT $2 OFFSET $3`, language, perPage, (page-1)*perPage)
	return updates, err
}

// GetRanking ranks novels by views over the last `days` days (Sri Lankan time).
// days = 0 ranks by all-time views.
func (r *NovelRepository) GetRanking(ctx context.Context, days int, language string, adult bool, limit int) ([]models.RankedNovel, error) {
	ranked := []models.RankedNovel{}
	if days == 0 {
		err := r.db.SelectContext(ctx, &ranked, `
			SELECT n.*, n.views AS period_views FROM novels n
			WHERE `+publicNovel+forEveryone(adult)+inLanguage+` AND n.views > 0
			ORDER BY n.views DESC, n.id LIMIT $2`, language, limit)
		return ranked, err
	}
	err := r.db.SelectContext(ctx, &ranked, `
		SELECT n.*, v.views AS period_views
		FROM (
			SELECT novel_id, SUM(views)::bigint AS views FROM novel_daily_views
			WHERE day > `+colomboToday+` - $3::int
			GROUP BY novel_id
		) v JOIN novels n ON n.id = v.novel_id
		WHERE `+publicNovel+forEveryone(adult)+inLanguage+`
		ORDER BY v.views DESC, n.follower_count DESC, n.id LIMIT $2`, language, limit, days)
	return ranked, err
}

// How long a story counts as new.
const newStoryDays = 60

// GetRising ranks stories that first appeared in the last weeks by the attention
// they got in the last seven days, so newcomers do not compete with old favourites.
// A follow says more than a read. Stories nobody has found yet come last, newest first.
func (r *NovelRepository) GetRising(ctx context.Context, language string, adult bool, limit int) ([]models.RankedNovel, error) {
	ranked := []models.RankedNovel{}
	err := r.db.SelectContext(ctx, &ranked, `
		SELECT n.*, COALESCE(v.views, 0) AS period_views
		FROM novels n
		LEFT JOIN LATERAL (
			SELECT SUM(views)::bigint AS views FROM novel_daily_views
			WHERE novel_id = n.id AND day > `+colomboToday+` - 7
		) v ON TRUE
		LEFT JOIN LATERAL (
			SELECT COUNT(*) AS follows FROM follows
			WHERE novel_id = n.id AND created_at > NOW() - INTERVAL '7 days'
		) f ON TRUE
		WHERE `+publicNovel+forEveryone(adult)+inLanguage+`
			AND n.first_published_at > NOW() - $3 * INTERVAL '1 day'
		ORDER BY COALESCE(v.views, 0) + 3 * f.follows DESC, n.first_published_at DESC, n.id
		LIMIT $2`, language, limit, newStoryDays)
	return ranked, err
}

// GetSimilar suggests what to read after a story: first its own language, then
// what it shares with others. A common genre says less than a common tag. After a poem
// come other poems, and after a story other stories.
func (r *NovelRepository) GetSimilar(ctx context.Context, novelID string, adult bool, limit int) ([]models.Novel, error) {
	novels := []models.Novel{}
	err := r.db.SelectContext(ctx, &novels, `
		SELECT n.* FROM novels n JOIN novels me ON me.id = $1 AND n.id <> me.id
		CROSS JOIN LATERAL (
			SELECT 2 * (SELECT COUNT(*) FROM novel_genres a JOIN novel_genres b USING (genre_id) WHERE a.novel_id = me.id AND b.novel_id = n.id)
				+ 3 * (SELECT COUNT(*) FROM unnest(n.tags) t WHERE t = ANY(me.tags))
				+ CASE WHEN n.author_id = me.author_id THEN 2 ELSE 0 END
				+ CASE WHEN n.novel_type = me.novel_type THEN 1 ELSE 0 END
				+ CASE WHEN (n.novel_type = 'poetry') = (me.novel_type = 'poetry') THEN 100 ELSE 0 END AS likeness
		) s
		WHERE `+publicNovel+forEveryone(adult)+`
		ORDER BY (n.language = me.language) DESC, `+tamilLast+`, s.likeness DESC, `+bestRated+`, n.views DESC, n.id
		LIMIT $2`, novelID, limit)
	return novels, err
}

// GetAwards lists the challenges a story won a place in.
func (r *NovelRepository) GetAwards(ctx context.Context, novelID string) ([]models.Award, error) {
	awards := []models.Award{}
	err := r.db.SelectContext(ctx, &awards, `
		SELECT c.title AS challenge_title, c.slug AS challenge_slug, e.place
		FROM challenge_entries e JOIN challenges c ON c.id = e.challenge_id
		WHERE e.novel_id = $1 AND e.place IS NOT NULL
		ORDER BY e.place, c.ends_at DESC`, novelID)
	return awards, err
}

// GetWriterAwards lists the challenges that somebody won a place in with a story that
// readers can still open.
func (r *NovelRepository) GetWriterAwards(ctx context.Context, authorID string, adult bool) ([]models.Award, error) {
	awards := []models.Award{}
	err := r.db.SelectContext(ctx, &awards, `
		SELECT c.title AS challenge_title, c.slug AS challenge_slug, e.place
		FROM challenge_entries e JOIN challenges c ON c.id = e.challenge_id JOIN novels n ON n.id = e.novel_id
		WHERE n.author_id = $1 AND e.place IS NOT NULL AND `+publicNovel+forEveryone(adult)+`
		ORDER BY e.place, c.ends_at DESC`, authorID)
	return awards, err
}

// RecordView counts one read of a chapter for the chapter, the novel and today's ranking.
func (r *NovelRepository) RecordView(ctx context.Context, novelID, chapterID string) error {
	_, err := r.db.ExecContext(ctx, `
		WITH ch AS (
			UPDATE chapters SET views = views + 1 WHERE id = $2 AND novel_id = $1 RETURNING novel_id
		), nv AS (
			UPDATE novels SET views = views + 1 WHERE id IN (SELECT novel_id FROM ch) RETURNING id
		)
		INSERT INTO novel_daily_views (novel_id, day, views)
		SELECT id, `+colomboToday+`, 1 FROM nv
		ON CONFLICT (novel_id, day) DO UPDATE SET views = novel_daily_views.views + 1`, novelID, chapterID)
	return err
}

// ListForAdmin searches every novel, including hidden and unpublished ones.
func (r *NovelRepository) ListForAdmin(ctx context.Context, query string, limit int) ([]models.Novel, error) {
	novels := []models.Novel{}
	err := r.db.SelectContext(ctx, &novels, `
		SELECT n.*, COALESCE(u.username, '') AS author_username
		FROM novels n LEFT JOIN users u ON u.id = n.author_id
		WHERE $1 = '' OR n.title ILIKE '%' || $1 || '%' OR n.author ILIKE '%' || $1 || '%'
		ORDER BY n.created_at DESC LIMIT $2`, escapeLike(query), limit)
	return novels, err
}

// SetHidden takes a story down or puts it back, and tells its writer.
func (r *NovelRepository) SetHidden(ctx context.Context, novelID string, hidden bool, reason string) (string, error) {
	var slug string
	err := r.db.GetContext(ctx, &slug, `
		WITH before AS (SELECT id, hidden FROM novels WHERE id = $1 FOR UPDATE),
		changed AS (
			UPDATE novels n SET hidden = $2, hidden_reason = $3::text FROM before WHERE n.id = before.id
			RETURNING n.id, n.slug, n.title, n.author_id, before.hidden AS was_hidden),
		told AS (
			INSERT INTO notifications (user_id, type, title, body, link)
			SELECT author_id, CASE WHEN $2 THEN 'taken_down' ELSE 'put_back' END, LEFT(title, 300), $3::text, '/dashboard/novel/' || id
			FROM changed WHERE author_id IS NOT NULL AND was_hidden <> $2)
		SELECT slug FROM changed`, novelID, hidden, reason)
	return slug, err
}

func (r *NovelRepository) SetFeatured(ctx context.Context, novelID string, featured bool) (string, error) {
	var slug string
	err := r.db.GetContext(ctx, &slug, "UPDATE novels SET featured = $2 WHERE id = $1 RETURNING slug", novelID, featured)
	return slug, err
}

// GetUploadedCovers returns the uploaded covers that stories use.
func (r *NovelRepository) GetUploadedCovers(ctx context.Context) ([]string, error) {
	covers := []string{}
	err := r.db.SelectContext(ctx, &covers, "SELECT cover_url FROM novels WHERE cover_url LIKE '/uploads/covers/%'")
	return covers, err
}

func (r *NovelRepository) GetGenresByNovelID(ctx context.Context, novelID string) ([]models.Genre, error) {
	var genres []models.Genre
	err := r.db.SelectContext(ctx, &genres, `
		SELECT g.* FROM genres g
		JOIN novel_genres ng ON g.id = ng.genre_id
		WHERE ng.novel_id = $1
		ORDER BY g.name`, novelID)
	if err != nil {
		return nil, err
	}
	return genres, nil
}

func escapeLike(q string) string {
	return strings.NewReplacer(`\`, `\\`, `%`, `\%`, `_`, `\_`).Replace(q)
}

// Search finds the words as typed, and also what they sound like: "gedara" finds
// ගෙදර (see package phonetic). Exact matches come first. It looks in every language, but
// among equals puts the one that this reader prefers first ("" for none).
func (r *NovelRepository) Search(ctx context.Context, query, language string, adult bool, limit int) ([]models.Novel, error) {
	novels, err := r.search(ctx, query, phonetic.Patterns(query, false), language, adult, limit)
	if loose := phonetic.Patterns(query, true); err == nil && len(novels) == 0 && len(loose) > 0 {
		return r.search(ctx, query, loose, language, adult, limit)
	}
	return novels, err
}

func (r *NovelRepository) search(ctx context.Context, query string, patterns [][]string, language string, adult bool, limit int) ([]models.Novel, error) {
	args := []any{"%" + escapeLike(query) + "%", limit, language}
	// Never true, but not the word FALSE: Postgres refuses to sort by a constant.
	soundsLike := "n.search_key IS NULL"
	for _, group := range patterns {
		args = append(args, pq.Array(group))
		soundsLike += " OR n.search_key LIKE ALL($" + strconv.Itoa(len(args)) + ")"
	}
	novels := []models.Novel{}
	err := r.db.SelectContext(ctx, &novels, `
		SELECT n.* FROM novels n
		WHERE `+publicNovel+forEveryone(adult)+` AND (
			n.title ILIKE $1 OR n.author ILIKE $1 OR n.description ILIKE $1
			OR EXISTS (SELECT 1 FROM unnest(n.tags) t WHERE t ILIKE $1)
			OR `+soundsLike+`)
		ORDER BY (n.title ILIKE $1) DESC, (n.author ILIKE $1) DESC, (`+soundsLike+`) DESC,
			(n.language = $3) DESC, `+tamilLast+`, n.views DESC, n.id
		LIMIT $2`, args...)
	return novels, err
}

// WriterFound is somebody in the results of a search, with the number of their works.
type WriterFound struct {
	FollowedAuthor
	Works int `json:"works" db:"works"`
}

// SearchWriters finds people who have published something by the username, by the name they
// show, or by what that sounds like. For the last it looks through the stories the same
// search has found, because the search key of a story contains the name of its writer.
func (r *NovelRepository) SearchWriters(ctx context.Context, query string, stories []models.Novel, adult bool, limit int) ([]WriterFound, error) {
	alike := []string{}
	for _, story := range stories {
		if story.AuthorID != nil && (phonetic.Matches(query, story.Author, false) || phonetic.Matches(query, story.Author, true)) {
			alike = append(alike, *story.AuthorID)
		}
	}
	name := escapeLike(strings.TrimPrefix(query, "@"))
	writers := []WriterFound{}
	err := r.db.SelectContext(ctx, &writers, `
		SELECT u.username, u.display_name, u.avatar_url, COUNT(*) AS works
		FROM users u JOIN novels n ON n.author_id = u.id
		WHERE u.deleted_at IS NULL AND u.suspended_at IS NULL AND `+publicNovel+forEveryone(adult)+`
			AND (u.username ILIKE '%' || $1 || '%' OR u.display_name ILIKE '%' || $1 || '%' OR u.id::text = ANY($2))
		GROUP BY u.id
		ORDER BY (u.username ILIKE $1 || '%' OR u.display_name ILIKE $1 || '%') DESC, SUM(n.views) DESC, u.id
		LIMIT $3`, name, pq.Array(alike), limit)
	return writers, err
}

// RefreshSearchKeys brings the stored search keys up to date: all of them, or one
// author's after a change of name. The server also runs it when it starts, so a
// better key takes effect with the next update.
func (r *NovelRepository) RefreshSearchKeys(ctx context.Context, authorID string) (int, error) {
	var rows []struct {
		ID        string         `db:"id"`
		Title     string         `db:"title"`
		Author    string         `db:"author"`
		Tags      pq.StringArray `db:"tags"`
		SearchKey string         `db:"search_key"`
	}
	if err := r.db.SelectContext(ctx, &rows, `
		SELECT id, title, author, tags, search_key FROM novels
		WHERE $1 = '' OR author_id::text = $1`, authorID); err != nil {
		return 0, err
	}
	changed := 0
	for _, row := range rows {
		key := searchKey(row.Title, row.Author, row.Tags)
		if key == row.SearchKey {
			continue
		}
		if _, err := r.db.ExecContext(ctx, "UPDATE novels SET search_key = $2 WHERE id = $1", row.ID, key); err != nil {
			return changed, err
		}
		changed++
	}
	return changed, nil
}

func searchKey(title, author string, tags []string) string {
	return phonetic.Key(append([]string{title, author}, tags...)...)
}

func (r *NovelRepository) GetAllGenres(ctx context.Context) ([]models.Genre, error) {
	var genres []models.Genre
	err := r.db.SelectContext(ctx, &genres, "SELECT * FROM genres ORDER BY name")
	return genres, err
}

func (r *NovelRepository) GetWarningsByNovelID(ctx context.Context, novelID string) ([]models.ContentWarning, error) {
	var warnings []models.ContentWarning
	err := r.db.SelectContext(ctx, &warnings, `
		SELECT w.* FROM content_warnings w
		JOIN novel_warnings nw ON w.id = nw.warning_id
		WHERE nw.novel_id = $1
		ORDER BY w.name`, novelID)
	if err != nil {
		return nil, err
	}
	return warnings, nil
}

func (r *NovelRepository) GetAllContentWarnings(ctx context.Context) ([]models.ContentWarning, error) {
	var warnings []models.ContentWarning
	err := r.db.SelectContext(ctx, &warnings, "SELECT * FROM content_warnings ORDER BY name")
	return warnings, err
}
