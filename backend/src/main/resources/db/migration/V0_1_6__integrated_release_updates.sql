-- Unreleased 0.1.6 integration: one transaction for all candidate schema changes.

-- Section: free-trial language and Agency notification inbox (develop PR199).
-- Free-trial mail follows the website language the visitor filled the form in.
-- Requests stored before this release came from the Vietnamese-first website, so they read Vietnamese.
ALTER TABLE support_trial_requests
    ADD COLUMN language text NOT NULL DEFAULT 'vi'
        CONSTRAINT support_trial_requests_language_check CHECK (language IN ('vi', 'en', 'ko'));
ALTER TABLE support_trial_requests ALTER COLUMN language DROP DEFAULT;

-- Agency console inbox: tickets it handles or raised, trial requests and hotels moved to it. The target is a ticket or a
-- trial request, so it carries no foreign key; a hotel ticket also names its hotel.
CREATE TABLE agency_notifications (
    id text PRIMARY KEY,
    agency_id text NOT NULL REFERENCES agency_accounts(id) ON DELETE RESTRICT,
    event_id text NOT NULL, kind text NOT NULL, title text NOT NULL, body text NOT NULL,
    target_id text,
    accommodation_id text REFERENCES accommodations(id) ON DELETE RESTRICT,
    params jsonb CONSTRAINT agency_notifications_params_check CHECK (params IS NULL OR jsonb_typeof(params) = 'object'),
    created_at timestamptz NOT NULL, read_at timestamptz,
    UNIQUE(event_id, agency_id),
    CONSTRAINT agency_notifications_kind_check CHECK (kind IN (
        'SUPPORT_TICKET_OPENED', 'SUPPORT_TICKET_TRANSFERRED', 'SUPPORT_TICKET_REPLIED', 'SUPPORT_TICKET_STATUS_CHANGED',
        'TRIAL_REQUEST_SUBMITTED', 'TRIAL_REQUEST_RELEASED', 'AGENCY_CLIENTS_TRANSFERRED'
    )),
    CONSTRAINT agency_notifications_target_check CHECK ((kind = 'AGENCY_CLIENTS_TRANSFERRED') = (target_id IS NULL))
);
CREATE INDEX agency_notifications_inbox ON agency_notifications(agency_id, created_at DESC, id DESC);
CREATE INDEX agency_notifications_unread ON agency_notifications(agency_id, created_at DESC, id DESC) WHERE read_at IS NULL;

-- Section: hotel login email namespace and reset challenge compatibility (Console task).
-- Hotel identity namespace: Owner and Staff share one normalized email key.
-- Never silently merge accounts or reuse an inactive Staff email. An operator must
-- resolve existing collisions explicitly before applying this migration.
LOCK TABLE accommodation_owner, accommodation_staffs IN SHARE ROW EXCLUSIVE MODE;
DO $$
BEGIN
    IF EXISTS (
        SELECT lower(btrim(email)) FROM (
            SELECT email FROM accommodation_owner
            UNION ALL SELECT email FROM accommodation_staffs
        ) accounts GROUP BY lower(btrim(email)) HAVING count(*) > 1
    ) THEN
        RAISE EXCEPTION 'Hotel login email collisions require explicit resolution before migration'
            USING ERRCODE = '23505';
    END IF;
END $$;

CREATE TABLE hotel_login_emails (
    email text PRIMARY KEY,
    subject_type text NOT NULL CHECK (subject_type IN ('OWNER', 'STAFF')),
    subject_id text NOT NULL,
    UNIQUE (subject_type, subject_id),
    CHECK (email = lower(btrim(email)) AND length(email) BETWEEN 3 AND 254)
);
INSERT INTO hotel_login_emails(email, subject_type, subject_id)
SELECT lower(btrim(email)), 'OWNER', id FROM accommodation_owner
UNION ALL SELECT lower(btrim(email)), 'STAFF', id FROM accommodation_staffs;

-- A real unique index arbitrates concurrent transactions across both source tables.
-- Trigger updates share the caller's transaction, so failed writes cannot leak reservations.
CREATE FUNCTION synchronize_hotel_login_email() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE
    kind text := CASE TG_TABLE_NAME WHEN 'accommodation_owner' THEN 'OWNER' ELSE 'STAFF' END;
BEGIN
    IF TG_OP IN ('DELETE', 'UPDATE') THEN
        DELETE FROM hotel_login_emails WHERE subject_type = kind AND subject_id = OLD.id;
    END IF;
    IF TG_OP IN ('INSERT', 'UPDATE') THEN
        INSERT INTO hotel_login_emails(email, subject_type, subject_id)
        VALUES (lower(btrim(NEW.email)), kind, NEW.id);
    END IF;
    RETURN NULL;
END $$;
CREATE TRIGGER accommodation_owner_login_email
AFTER INSERT OR UPDATE OF email, id OR DELETE ON accommodation_owner
FOR EACH ROW EXECUTE FUNCTION synchronize_hotel_login_email();
CREATE TRIGGER accommodation_staffs_login_email
AFTER INSERT OR UPDATE OF email, id OR DELETE ON accommodation_staffs
FOR EACH ROW EXECUTE FUNCTION synchronize_hotel_login_email();

-- Disposable test/development schema resets also preserve the derived registry invariant.
CREATE FUNCTION clear_truncated_hotel_login_emails() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
    DELETE FROM hotel_login_emails
    WHERE subject_type = CASE TG_TABLE_NAME WHEN 'accommodation_owner' THEN 'OWNER' ELSE 'STAFF' END;
    RETURN NULL;
END $$;
CREATE TRIGGER accommodation_owner_login_email_truncate AFTER TRUNCATE ON accommodation_owner
FOR EACH STATEMENT EXECUTE FUNCTION clear_truncated_hotel_login_emails();
CREATE TRIGGER accommodation_staffs_login_email_truncate AFTER TRUNCATE ON accommodation_staffs
FOR EACH STATEMENT EXECUTE FUNCTION clear_truncated_hotel_login_emails();

-- Previous releases used separate typed reset-ID namespaces. Retire only pending
-- hotel password-reset codes at this transition and allow an immediate replacement;
-- otherwise cooldown reuse could return a new opaque ID for an old stored code.
UPDATE auth_challenges
SET invalidated_at = greatest(created_at, now()),
    resend_available_at = greatest(created_at, now()),
    updated_at = greatest(updated_at, created_at, now())
WHERE subject_type IN ('OWNER', 'STAFF') AND purpose = 'PASSWORD_RESET'
  AND consumed_at IS NULL AND invalidated_at IS NULL;


-- Section: optional PWA booking channel and persistent Guest device cookies (PWA task).
-- PWA optional booking-channel declaration.
-- Unknown stays NULL: do not invent not_online/other or rewrite historical answers.
-- The existing guest_checkin_groups_ota_check continues to reject unsupported values.
ALTER TABLE guest_checkin_groups ALTER COLUMN ota_source DROP NOT NULL;


-- Persistent guest device cookies: opaque secrets stay only in HttpOnly browser cookies.
-- This transport expiry never bypasses current stay/admission/checkout authorization.
CREATE TABLE auth_guest_device_sessions (
    id varchar(64) PRIMARY KEY,
    token_hash varchar(128) NOT NULL UNIQUE,
    reservation_id varchar(64) NOT NULL REFERENCES reservations(id) ON DELETE CASCADE,
    accommodation_id varchar(64) NOT NULL REFERENCES accommodations(id) ON DELETE CASCADE,
    origin text NOT NULL,
    token_issued_at timestamptz,
    token_expires_at timestamptz NOT NULL,
    expires_at timestamptz NOT NULL,
    created_at timestamptz NOT NULL,
    revoked_at timestamptz,
    CHECK (expires_at > created_at),
    CHECK (revoked_at IS NULL OR revoked_at >= created_at)
);
CREATE INDEX auth_guest_device_sessions_reservation_idx ON auth_guest_device_sessions (reservation_id);
CREATE INDEX auth_guest_device_sessions_expiry_idx ON auth_guest_device_sessions (expires_at) WHERE revoked_at IS NULL;
