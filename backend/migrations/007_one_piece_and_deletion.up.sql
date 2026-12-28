-- =====================================================
-- V7: ideas from the first Aetha, the group project this site grew out of.
-- docs/FEATURES.md says who needs each of these and why.
-- =====================================================

-- Three kinds of work: a novel in chapters, a short story, a poem. "Light novel" and
-- "published book" asked writers for a decision that changed nothing for readers.
UPDATE novels SET novel_type = 'web_novel' WHERE novel_type NOT IN ('short_story', 'poetry');
ALTER TABLE novels ADD CONSTRAINT novels_novel_type_check CHECK (novel_type IN ('web_novel', 'short_story', 'poetry'));

-- The beginning of the text, for lists: of a poem, whose first lines say more than any
-- description, and of a story that has none. The server keeps it up to date.
ALTER TABLE novels ADD COLUMN IF NOT EXISTS opening TEXT NOT NULL DEFAULT '';
UPDATE novels SET opening = COALESCE((
    SELECT LEFT(BTRIM(REGEXP_REPLACE(LEFT(content_md, 500), '[*_~#>\\]', '', 'g'), E' \n\r\t'), 240)
    FROM chapters WHERE novel_id = novels.id AND status = 'published' ORDER BY chapter_number LIMIT 1), '')
WHERE novel_type = 'poetry' OR BTRIM(COALESCE(description, '')) = '';

-- People can delete their account. Almost everything they own already goes with it. Two
-- things stay, without a name: the empty place of a comment that others answered, and a
-- report, which the moderators still have to look at. Notices that other people got about
-- this person carry the name and often the words, so they go too.
ALTER TABLE notifications ADD COLUMN IF NOT EXISTS actor_id UUID REFERENCES users(id) ON DELETE CASCADE;
ALTER TABLE comments ALTER COLUMN user_id DROP NOT NULL;
ALTER TABLE comments DROP CONSTRAINT comments_user_id_fkey,
    ADD CONSTRAINT comments_user_id_fkey FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE SET NULL;
ALTER TABLE reports ALTER COLUMN reporter_id DROP NOT NULL;
ALTER TABLE reports DROP CONSTRAINT reports_reporter_id_fkey,
    ADD CONSTRAINT reports_reporter_id_fkey FOREIGN KEY (reporter_id) REFERENCES users(id) ON DELETE SET NULL;
ALTER TABLE reports DROP CONSTRAINT reports_reviewed_by_fkey,
    ADD CONSTRAINT reports_reviewed_by_fkey FOREIGN KEY (reviewed_by) REFERENCES users(id) ON DELETE SET NULL;
