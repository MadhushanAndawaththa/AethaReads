-- =====================================================
-- V6: what readers and writers of web-novel sites ask for.
-- docs/FEATURES.md says who needs each of these and why.
-- =====================================================

-- Chapters: a note to readers, and hearts ------------------
ALTER TABLE chapters ADD COLUMN IF NOT EXISTS author_note TEXT NOT NULL DEFAULT '';
ALTER TABLE chapters ADD COLUMN IF NOT EXISTS like_count INT NOT NULL DEFAULT 0;

CREATE TABLE IF NOT EXISTS chapter_likes (
    chapter_id UUID NOT NULL REFERENCES chapters(id) ON DELETE CASCADE,
    reader VARCHAR(64) NOT NULL,            -- 'u:' + account, or 'g:' + keyed hash for a guest
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    PRIMARY KEY (chapter_id, reader)
);

-- Stories ---------------------------------------------------
ALTER TABLE novels ADD COLUMN IF NOT EXISTS rating_count INT NOT NULL DEFAULT 0;
ALTER TABLE novels ADD COLUMN IF NOT EXISTS adult BOOLEAN NOT NULL DEFAULT FALSE;
ALTER TABLE novels ADD COLUMN IF NOT EXISTS search_key TEXT NOT NULL DEFAULT '';
-- Set once. Decides what is "new", and that a story is announced only one time.
ALTER TABLE novels ADD COLUMN IF NOT EXISTS first_published_at TIMESTAMPTZ DEFAULT NULL;

UPDATE novels n SET
    rating_count = (SELECT COUNT(*) FROM reviews r WHERE r.novel_id = n.id AND r.deleted_at IS NULL AND r.hidden = FALSE),
    adult = EXISTS (SELECT 1 FROM novel_warnings nw JOIN content_warnings w ON w.id = nw.warning_id
                    WHERE nw.novel_id = n.id AND w.slug = 'sexual-content'),
    first_published_at = (SELECT MIN(COALESCE(c.published_at, c.created_at)) FROM chapters c
                          WHERE c.novel_id = n.id AND c.status = 'published');

CREATE INDEX IF NOT EXISTS idx_novels_first_published ON novels (first_published_at DESC) WHERE hidden = FALSE;

-- Ratings: one score instead of four. Existing reviews keep their average. ---
ALTER TABLE reviews ALTER COLUMN overall_rating DROP EXPRESSION IF EXISTS;
ALTER TABLE reviews ALTER COLUMN overall_rating SET NOT NULL;
ALTER TABLE reviews ADD CONSTRAINT reviews_overall_rating_range CHECK (overall_rating BETWEEN 1 AND 5);
ALTER TABLE reviews DROP COLUMN IF EXISTS rating_story;
ALTER TABLE reviews DROP COLUMN IF EXISTS rating_style;
ALTER TABLE reviews DROP COLUMN IF EXISTS rating_grammar;
ALTER TABLE reviews DROP COLUMN IF EXISTS rating_character;

-- Library -----------------------------------------------------
ALTER TABLE reading_progress ADD COLUMN IF NOT EXISTS finished_at TIMESTAMPTZ DEFAULT NULL;
UPDATE reading_progress rp SET finished_at = rp.updated_at
WHERE rp.scroll_position >= 90 AND rp.chapter_number >= (
    SELECT MAX(chapter_number) FROM chapters c WHERE c.novel_id = rp.novel_id AND c.status = 'published');

CREATE TABLE IF NOT EXISTS reading_lists (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    name VARCHAR(80) NOT NULL DEFAULT '',   -- '' is the built-in "Read later" list
    is_public BOOLEAN NOT NULL DEFAULT FALSE,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    CHECK (name <> '' OR is_public = FALSE)
);
CREATE INDEX IF NOT EXISTS idx_reading_lists_user ON reading_lists (user_id);
CREATE UNIQUE INDEX IF NOT EXISTS idx_reading_lists_later ON reading_lists (user_id) WHERE name = '';

CREATE TABLE IF NOT EXISTS reading_list_items (
    list_id UUID NOT NULL REFERENCES reading_lists(id) ON DELETE CASCADE,
    novel_id UUID NOT NULL REFERENCES novels(id) ON DELETE CASCADE,
    added_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    PRIMARY KEY (list_id, novel_id)
);
CREATE INDEX IF NOT EXISTS idx_reading_list_items_novel ON reading_list_items (novel_id);

-- Following a writer --------------------------------------------
CREATE TABLE IF NOT EXISTS author_follows (
    user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    author_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    PRIMARY KEY (user_id, author_id),
    CHECK (user_id <> author_id)
);
CREATE INDEX IF NOT EXISTS idx_author_follows_author ON author_follows (author_id);

-- Private corrections from readers --------------------------------
CREATE TABLE IF NOT EXISTS corrections (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    chapter_id UUID NOT NULL REFERENCES chapters(id) ON DELETE CASCADE,
    user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    original TEXT NOT NULL,
    suggestion TEXT NOT NULL,
    text_before TEXT NOT NULL DEFAULT '',   -- neighbouring words, to find the right place
    text_after TEXT NOT NULL DEFAULT '',
    status VARCHAR(10) NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'accepted', 'declined')),
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    resolved_at TIMESTAMPTZ DEFAULT NULL
);
CREATE INDEX IF NOT EXISTS idx_corrections_pending ON corrections (chapter_id) WHERE status = 'pending';

-- Writers' profiles and challenge winners ---------------------------
ALTER TABLE author_profiles ADD COLUMN IF NOT EXISTS support_url VARCHAR(300) NOT NULL DEFAULT '';
ALTER TABLE challenge_entries ADD COLUMN IF NOT EXISTS place SMALLINT DEFAULT NULL CHECK (place BETWEEN 1 AND 3);
CREATE UNIQUE INDEX IF NOT EXISTS idx_challenge_entries_place ON challenge_entries (challenge_id, place) WHERE place IS NOT NULL;

-- Notices on the phone ------------------------------------------------
ALTER TABLE notifications ADD COLUMN IF NOT EXISTS pushed_at TIMESTAMPTZ DEFAULT NULL;
UPDATE notifications SET pushed_at = created_at;    -- nobody wants old news
CREATE INDEX IF NOT EXISTS idx_notifications_unpushed ON notifications (created_at) WHERE pushed_at IS NULL;

CREATE TABLE IF NOT EXISTS push_subscriptions (
    endpoint TEXT PRIMARY KEY,
    user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    p256dh VARCHAR(200) NOT NULL,
    auth VARCHAR(100) NOT NULL,
    language VARCHAR(5) NOT NULL DEFAULT 'en',
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_push_subscriptions_user ON push_subscriptions (user_id);

-- Values the server makes for itself, such as the key that signs notices ----
CREATE TABLE IF NOT EXISTS site_settings (
    key VARCHAR(50) PRIMARY KEY,
    value TEXT NOT NULL
);

-- How often optional tools are used. Counts only: no people, no stories. ----
CREATE TABLE IF NOT EXISTS feature_use (
    day DATE NOT NULL,
    feature VARCHAR(30) NOT NULL,
    uses BIGINT NOT NULL DEFAULT 0,
    PRIMARY KEY (day, feature)
);
