ALTER TABLE notifications DROP COLUMN IF EXISTS actor_id;
ALTER TABLE reports DROP CONSTRAINT reports_reviewed_by_fkey,
    ADD CONSTRAINT reports_reviewed_by_fkey FOREIGN KEY (reviewed_by) REFERENCES users(id);
-- Rows of deleted accounts have no place in the old tables.
DELETE FROM reports WHERE reporter_id IS NULL;
ALTER TABLE reports DROP CONSTRAINT reports_reporter_id_fkey,
    ADD CONSTRAINT reports_reporter_id_fkey FOREIGN KEY (reporter_id) REFERENCES users(id) ON DELETE CASCADE;
ALTER TABLE reports ALTER COLUMN reporter_id SET NOT NULL;
DELETE FROM comments WHERE user_id IS NULL;
ALTER TABLE comments DROP CONSTRAINT comments_user_id_fkey,
    ADD CONSTRAINT comments_user_id_fkey FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE;
ALTER TABLE comments ALTER COLUMN user_id SET NOT NULL;

ALTER TABLE novels DROP COLUMN IF EXISTS opening;
ALTER TABLE novels DROP CONSTRAINT IF EXISTS novels_novel_type_check;
