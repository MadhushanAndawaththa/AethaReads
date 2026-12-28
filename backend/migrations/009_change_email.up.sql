-- =====================================================
-- V9: people can correct or change the email address of their account.
-- docs/FEATURES.md says who needs this and why.
-- =====================================================

-- A link confirms the address it was sent to, whatever address the account has by now.
ALTER TABLE email_verification_tokens ADD COLUMN IF NOT EXISTS email VARCHAR(255);
UPDATE email_verification_tokens t SET email = u.email FROM users u WHERE u.id = t.user_id AND t.email IS NULL;
ALTER TABLE email_verification_tokens ALTER COLUMN email SET NOT NULL;
