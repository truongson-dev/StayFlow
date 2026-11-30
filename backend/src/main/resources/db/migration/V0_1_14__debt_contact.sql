-- Debt contact (owner decision 2026-11-01): a debt keeps its own optional contact (person, phone, email) so the front
-- desk knows whom to call when it falls due. The columns are a copy, never a link: a later supplier edit does not
-- rewrite a past debt. Existing debts have no contact. Limits mirror the supplier's phone (40) and email (254) and the
-- party name (160); the application stores a blank as NULL, so a stored value is never empty.
ALTER TABLE debts
    ADD COLUMN contact_name text,
    ADD COLUMN contact_phone text,
    ADD COLUMN contact_email text,
    ADD CONSTRAINT debts_contact_name_check CHECK (contact_name IS NULL OR char_length(contact_name) BETWEEN 1 AND 160),
    ADD CONSTRAINT debts_contact_phone_check CHECK (contact_phone IS NULL OR char_length(contact_phone) BETWEEN 1 AND 40),
    ADD CONSTRAINT debts_contact_email_check CHECK (contact_email IS NULL OR char_length(contact_email) BETWEEN 1 AND 254);
