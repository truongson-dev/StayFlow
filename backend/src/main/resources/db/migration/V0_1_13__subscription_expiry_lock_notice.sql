-- Transactional mail (owner decision 2026-10-31): the Owner and the managing Agency hear once per period that a plan
-- ended and its hotels are locked. expiry_locked_notified_for records the period end already announced, like
-- expiry_reminded_for does for the one-day reminder. Every period that ended before this release is marked announced, so
-- the deploy mails nobody about hotels locked long ago.
ALTER TABLE owner_subscriptions ADD COLUMN expiry_locked_notified_for timestamptz;
UPDATE owner_subscriptions SET expiry_locked_notified_for = expires_at WHERE expires_at <= now();
