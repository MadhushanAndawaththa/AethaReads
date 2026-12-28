DROP TABLE IF EXISTS feature_use;
DROP TABLE IF EXISTS site_settings;
DROP TABLE IF EXISTS push_subscriptions;
DROP INDEX IF EXISTS idx_notifications_unpushed;
ALTER TABLE notifications DROP COLUMN IF EXISTS pushed_at;
DROP INDEX IF EXISTS idx_challenge_entries_place;
ALTER TABLE challenge_entries DROP COLUMN IF EXISTS place;
ALTER TABLE author_profiles DROP COLUMN IF EXISTS support_url;
DROP TABLE IF EXISTS corrections;
DROP TABLE IF EXISTS author_follows;
DROP TABLE IF EXISTS reading_list_items;
DROP TABLE IF EXISTS reading_lists;
ALTER TABLE reading_progress DROP COLUMN IF EXISTS finished_at;

-- The four old scores come back as copies of the single one.
ALTER TABLE reviews ADD COLUMN rating_story SMALLINT, ADD COLUMN rating_style SMALLINT,
    ADD COLUMN rating_grammar SMALLINT, ADD COLUMN rating_character SMALLINT;
UPDATE reviews SET rating_story = ROUND(overall_rating), rating_style = ROUND(overall_rating),
    rating_grammar = ROUND(overall_rating), rating_character = ROUND(overall_rating);
ALTER TABLE reviews ALTER COLUMN rating_story SET NOT NULL, ALTER COLUMN rating_style SET NOT NULL,
    ALTER COLUMN rating_grammar SET NOT NULL, ALTER COLUMN rating_character SET NOT NULL,
    ADD CHECK (rating_story BETWEEN 1 AND 5), ADD CHECK (rating_style BETWEEN 1 AND 5),
    ADD CHECK (rating_grammar BETWEEN 1 AND 5), ADD CHECK (rating_character BETWEEN 1 AND 5);
ALTER TABLE reviews DROP COLUMN overall_rating;
ALTER TABLE reviews ADD COLUMN overall_rating DECIMAL(3,2) GENERATED ALWAYS AS (
    (rating_story + rating_style + rating_grammar + rating_character)::decimal / 4) STORED;
CREATE INDEX idx_reviews_novel ON reviews(novel_id, overall_rating DESC) WHERE deleted_at IS NULL;

DROP INDEX IF EXISTS idx_novels_first_published;
ALTER TABLE novels DROP COLUMN IF EXISTS first_published_at;
ALTER TABLE novels DROP COLUMN IF EXISTS search_key;
ALTER TABLE novels DROP COLUMN IF EXISTS adult;
ALTER TABLE novels DROP COLUMN IF EXISTS rating_count;
DROP TABLE IF EXISTS chapter_likes;
ALTER TABLE chapters DROP COLUMN IF EXISTS like_count;
ALTER TABLE chapters DROP COLUMN IF EXISTS author_note;
