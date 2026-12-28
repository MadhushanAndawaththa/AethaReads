-- =====================================================
-- V8: the language somebody prefers counts on every device where they sign in.
-- docs/FEATURES.md says who needs this and why.
-- =====================================================

-- The language of the site. '' stands for "never chosen": the browser decides then.
ALTER TABLE users ADD COLUMN IF NOT EXISTS language VARCHAR(2) NOT NULL DEFAULT ''
    CONSTRAINT users_language_check CHECK (language IN ('', 'si', 'en', 'ta'));

-- The language of the stories in lists. Many people here keep their phone in English and
-- read in Sinhala. '' stands for "the same as the site".
ALTER TABLE users ADD COLUMN IF NOT EXISTS story_language VARCHAR(3) NOT NULL DEFAULT ''
    CONSTRAINT users_story_language_check CHECK (story_language IN ('', 'all', 'si', 'en', 'ta'));
