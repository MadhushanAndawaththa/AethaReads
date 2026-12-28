-- =====================================================
-- V5 launch: discovery, trilingual catalogue, moderation of novels,
-- rankings, reading streaks and writing challenges
-- =====================================================

-- Novels -------------------------------------------------
ALTER TABLE novels ADD COLUMN IF NOT EXISTS hidden BOOLEAN NOT NULL DEFAULT FALSE;
ALTER TABLE novels ADD COLUMN IF NOT EXISTS hidden_reason TEXT NOT NULL DEFAULT '';
ALTER TABLE novels ADD COLUMN IF NOT EXISTS featured BOOLEAN NOT NULL DEFAULT FALSE;
ALTER TABLE novels ADD COLUMN IF NOT EXISTS word_count BIGINT NOT NULL DEFAULT 0;
ALTER TABLE novels ADD COLUMN IF NOT EXISTS last_chapter_at TIMESTAMPTZ DEFAULT NULL;
ALTER TABLE novels ADD COLUMN IF NOT EXISTS tags TEXT[] NOT NULL DEFAULT '{}';

-- Chapters: remember which ones followers were already told about
ALTER TABLE chapters ADD COLUMN IF NOT EXISTS notified_at TIMESTAMPTZ DEFAULT NULL;
UPDATE chapters SET notified_at = NOW() WHERE status = 'published';
UPDATE chapters SET published_at = created_at WHERE status = 'published' AND published_at IS NULL;

UPDATE novels n SET
    chapter_count   = s.chapters,
    word_count      = s.words,
    last_chapter_at = s.last_at
FROM (
    SELECT novel_id, COUNT(*) AS chapters, COALESCE(SUM(word_count), 0) AS words, MAX(published_at) AS last_at
    FROM chapters WHERE status = 'published' GROUP BY novel_id
) s
WHERE s.novel_id = n.id;

-- Author names were stored empty for every novel created in the studio
UPDATE novels n
SET author = COALESCE(NULLIF(u.display_name, ''), u.username)
FROM users u
WHERE n.author_id = u.id AND TRIM(n.author) = '';

CREATE INDEX IF NOT EXISTS idx_novels_last_chapter ON novels (last_chapter_at DESC NULLS LAST) WHERE hidden = FALSE;
CREATE INDEX IF NOT EXISTS idx_novels_tags ON novels USING GIN (tags);
CREATE INDEX IF NOT EXISTS idx_novels_featured ON novels (featured) WHERE featured = TRUE;

-- Rankings: one row per novel per (Sri Lankan) day --------
CREATE TABLE IF NOT EXISTS novel_daily_views (
    novel_id UUID NOT NULL REFERENCES novels(id) ON DELETE CASCADE,
    day DATE NOT NULL,
    views BIGINT NOT NULL DEFAULT 0,
    PRIMARY KEY (novel_id, day)
);
CREATE INDEX IF NOT EXISTS idx_novel_daily_views_day ON novel_daily_views (day);

-- Reading streaks -----------------------------------------
CREATE TABLE IF NOT EXISTS reading_days (
    user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    day DATE NOT NULL,
    PRIMARY KEY (user_id, day)
);

-- Writing challenges --------------------------------------
CREATE TABLE IF NOT EXISTS challenges (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    slug VARCHAR(200) NOT NULL UNIQUE,
    title VARCHAR(200) NOT NULL,
    description TEXT NOT NULL DEFAULT '',
    language VARCHAR(20) NOT NULL DEFAULT '',   -- '' = open to every language
    min_words INT NOT NULL DEFAULT 0,
    starts_at TIMESTAMPTZ NOT NULL,
    ends_at TIMESTAMPTZ NOT NULL,
    created_by UUID REFERENCES users(id) ON DELETE SET NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    CHECK (ends_at > starts_at)
);
CREATE TABLE IF NOT EXISTS challenge_entries (
    challenge_id UUID NOT NULL REFERENCES challenges(id) ON DELETE CASCADE,
    novel_id UUID NOT NULL REFERENCES novels(id) ON DELETE CASCADE,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    PRIMARY KEY (challenge_id, novel_id)
);

-- Usernames are looked up case-insensitively
CREATE INDEX IF NOT EXISTS idx_users_username_lower ON users (LOWER(username));

-- Reference data (previously only created together with demo novels) ---
ALTER TABLE genres ADD COLUMN IF NOT EXISTS name_si VARCHAR(100) NOT NULL DEFAULT '';
ALTER TABLE genres ADD COLUMN IF NOT EXISTS name_ta VARCHAR(100) NOT NULL DEFAULT '';

INSERT INTO genres (name, slug, name_si, name_ta) VALUES
    ('Action',         'action',         'ක්‍රියාදාම',        'அதிரடி'),
    ('Adventure',      'adventure',      'වික්‍රමාන්විත',      'சாகசம்'),
    ('Fantasy',        'fantasy',        'ෆැන්ටසි',           'கற்பனை'),
    ('Romance',        'romance',        'ආදර කතා',          'காதல்'),
    ('Sci-Fi',         'sci-fi',         'විද්‍යා ප්‍රබන්ධ',     'அறிவியல் புனைவு'),
    ('Mystery',        'mystery',        'අභිරහස්',           'மர்மம்'),
    ('Horror',         'horror',         'හොල්මන් හා භීතිය',   'திகில்'),
    ('Comedy',         'comedy',         'හාස්‍ය',             'நகைச்சுவை'),
    ('Drama',          'drama',          'නාට්‍යමය',           'நாடகம்'),
    ('Slice of Life',  'slice-of-life',  'එදිනෙදා ජීවිතය',     'அன்றாட வாழ்க்கை'),
    ('Martial Arts',   'martial-arts',   'සටන් කලා',          'தற்காப்புக் கலை'),
    ('Supernatural',   'supernatural',   'අද්භූත',             'அமானுஷ்யம்'),
    ('Folklore',       'folklore',       'ජනකතා',            'நாட்டார் கதை'),
    ('Historical',     'historical',     'ඓතිහාසික',          'வரலாறு'),
    ('Village Life',   'village-life',   'ගැමි ජීවිතය',        'கிராம வாழ்க்கை'),
    ('Campus',         'campus',         'සරසවි කතා',         'வளாகக் கதை'),
    ('Thriller',       'thriller',       'ත්‍රාසජනක',          'திரில்லர்'),
    ('Family',         'family',         'පවුල',              'குடும்பம்'),
    ('Children',       'children',       'ළමා කතා',          'சிறுவர் கதை')
ON CONFLICT (name) DO UPDATE SET name_si = EXCLUDED.name_si, name_ta = EXCLUDED.name_ta;

INSERT INTO content_warnings (name, slug) VALUES
    ('Graphic Violence', 'graphic-violence'),
    ('Strong Language',  'strong-language'),
    ('Sexual Content',   'sexual-content'),
    ('Self Harm',        'self-harm'),
    ('Abuse',            'abuse'),
    ('Drug Use',         'drug-use')
ON CONFLICT DO NOTHING;
