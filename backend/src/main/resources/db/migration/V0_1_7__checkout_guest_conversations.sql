-- Guest checkout conversations belong to one explicit request generation and receptionist.
-- Release 0.1.7 additive schema; published migrations through V0_1_6 remain immutable.
ALTER TABLE communication_channels ADD COLUMN checkout_reservation_id text;
ALTER TABLE communication_channels
    ADD CONSTRAINT communication_checkout_stay_fk FOREIGN KEY (checkout_reservation_id, accommodation_id)
        REFERENCES reservations(id, accommodation_id) ON DELETE RESTRICT,
    ADD CONSTRAINT communication_checkout_task_exclusive CHECK (request_id IS NULL OR checkout_reservation_id IS NULL),
    ADD CONSTRAINT communication_checkout_no_voice CHECK (checkout_reservation_id IS NULL OR NOT is_voice_open);
CREATE INDEX communication_checkout_stay_idx ON communication_channels(accommodation_id, checkout_reservation_id)
    WHERE checkout_reservation_id IS NOT NULL;

CREATE TABLE booking_checkout_conversations (
    accommodation_id text NOT NULL,
    reservation_id text NOT NULL,
    requested_at timestamptz NOT NULL,
    channel_id text NOT NULL,
    receptionist_staff_id text NOT NULL,
    PRIMARY KEY (reservation_id, requested_at),
    CONSTRAINT booking_checkout_conversations_channel_uq UNIQUE(channel_id),
    CONSTRAINT booking_checkout_conversations_stay_fk FOREIGN KEY (reservation_id, accommodation_id)
        REFERENCES reservations(id, accommodation_id) ON DELETE RESTRICT,
    CONSTRAINT booking_checkout_conversations_channel_fk FOREIGN KEY (channel_id, accommodation_id)
        REFERENCES communication_channels(id, accommodation_id) ON DELETE RESTRICT,
    CONSTRAINT booking_checkout_conversations_staff_fk FOREIGN KEY (receptionist_staff_id, accommodation_id)
        REFERENCES accommodation_staffs(id, accommodation_id) ON DELETE RESTRICT
);


-- Guest Web Push: Notification owns encrypted subscriptions, bounded delivery outbox and foreground acknowledgements.
-- Delivery history deliberately has no subscription FK: unsubscription cancels pending work but retains
-- opaque delivery IDs; application resolution still requires the current device/session/stay binding.
ALTER TABLE auth_guest_device_sessions ADD CONSTRAINT auth_guest_device_sessions_scope_uq
    UNIQUE(id, accommodation_id, reservation_id);
CREATE TABLE notification_guest_web_push_devices (
    session_id text PRIMARY KEY,
    accommodation_id text NOT NULL,
    reservation_id text NOT NULL,
    endpoint_hash varchar(64) NOT NULL UNIQUE CHECK (endpoint_hash ~ '^[0-9a-f]{64}$'),
    sealed_subscription text NOT NULL CHECK (length(sealed_subscription) > 0),
    language varchar(16) NOT NULL CHECK (language IN ('vi','en','ko')),
    CONSTRAINT notification_guest_web_push_device_session_fk
        FOREIGN KEY(session_id, accommodation_id, reservation_id)
        REFERENCES auth_guest_device_sessions(id, accommodation_id, reservation_id) ON DELETE CASCADE
);
CREATE INDEX notification_guest_web_push_stay_idx
    ON notification_guest_web_push_devices(accommodation_id, reservation_id);

CREATE TABLE notification_guest_web_push_deliveries (
    id text PRIMARY KEY,
    session_id text NOT NULL,
    accommodation_id text NOT NULL,
    reservation_id text NOT NULL,
    channel_id text NOT NULL,
    message_id text NOT NULL,
    created_at timestamptz NOT NULL,
    not_before timestamptz NOT NULL,
    expires_at timestamptz NOT NULL CHECK (expires_at > created_at),
    attempts integer NOT NULL DEFAULT 0 CHECK (attempts >= 0),
    status varchar(16) NOT NULL DEFAULT 'PENDING'
        CHECK (status IN ('PENDING','SENT','CANCELLED','FAILED','EXPIRED','ACKNOWLEDGED')),
    UNIQUE(message_id, session_id)
);
CREATE INDEX notification_guest_web_push_due_idx
    ON notification_guest_web_push_deliveries(not_before, id) WHERE status = 'PENDING';
CREATE INDEX notification_guest_web_push_session_pending_idx
    ON notification_guest_web_push_deliveries(session_id) WHERE status = 'PENDING';
CREATE INDEX notification_guest_web_push_expiry_idx ON notification_guest_web_push_deliveries(expires_at);

CREATE TABLE notification_guest_web_push_acknowledgements (
    session_id text NOT NULL,
    message_id text NOT NULL,
    expires_at timestamptz NOT NULL,
    PRIMARY KEY(session_id, message_id)
);
CREATE INDEX notification_guest_web_push_ack_expiry_idx ON notification_guest_web_push_acknowledgements(expires_at);
