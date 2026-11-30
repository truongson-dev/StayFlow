-- StayFlow initial schema v0.0.0, PostgreSQL.
-- Source: https://yjpaslu5aeor.jp.larksuite.com/docx/FAi2dfQg1oa3qrxNBuDj7rGbpDc
-- Base ERD read with lark-cli on 2026-09-05, including constraint register F01-F52; F53-F54 added for the BPMN process catalog.
-- Consolidated v0.0.0 baseline includes the approved Authorization, Property and Reservation contracts,
-- per-session action verification stamps and the Admin/Agency platform authorization tables.
-- Migration and seed versions equal the application version (pom.xml 0.0.0-SNAPSHOT → V0_0_0);
-- this file is the single fresh-database baseline, not an upgrade path.
-- Business codes remain text; approved accommodation lifecycle values have a CHECK constraint.
-- L01-L17 are application-resolved references, deliberately not foreign keys; L08-L09 are retired.
-- IDs and timestamps are provided by the application; only documented defaults are added.

CREATE TABLE admins (
    id text NOT NULL,
    name text NOT NULL,
    email text NOT NULL,
    password_hash text NOT NULL,
    phone text,
    role text NOT NULL,
    is_active boolean NOT NULL DEFAULT true,
    created_at timestamptz NOT NULL,
    updated_at timestamptz NOT NULL,
    CONSTRAINT admins_pkey PRIMARY KEY (id),
    CONSTRAINT admins_email_unique UNIQUE (email)
);

CREATE TABLE accommodation_owner (
    id text NOT NULL,
    email text NOT NULL,
    password_hash text NOT NULL,
    name text NOT NULL,
    phone text,
    is_active boolean NOT NULL DEFAULT true,
    created_at timestamptz NOT NULL,
    updated_at timestamptz NOT NULL,
    CONSTRAINT accommodation_owner_pkey PRIMARY KEY (id),
    CONSTRAINT accommodation_owner_u1 UNIQUE (email)
);

CREATE TABLE accommodations (
    id text NOT NULL,
    owner_id text NOT NULL,
    name text NOT NULL,
    code text NOT NULL,
    type text NOT NULL,
    address text,
    hotline text,
    email text,
    status text NOT NULL,
    deleted_at timestamptz,
    created_at timestamptz NOT NULL,
    updated_at timestamptz NOT NULL,
    CONSTRAINT accommodations_pkey PRIMARY KEY (id),
    CONSTRAINT accommodations_u1 UNIQUE (code),
    CONSTRAINT accommodations_status_contract CHECK (status IN ('active', 'suspended'))
);

CREATE TABLE auth_refresh_sessions (
    id text NOT NULL,
    subject_type text NOT NULL,
    subject_id text NOT NULL,
    accommodation_id text,
    refresh_jti text NOT NULL,
    family_id text,
    token_hash text NOT NULL,
    issued_at timestamptz NOT NULL,
    expires_at timestamptz NOT NULL,
    rotated_at timestamptz,
    revoked_at timestamptz,
    replaced_by_jti text,
    created_at timestamptz NOT NULL,
    updated_at timestamptz NOT NULL,
    work_shift_id text,
    revoke_permissions_verified_at timestamptz,
    room_activation_verified_at timestamptz,
    CONSTRAINT auth_refresh_sessions_pkey PRIMARY KEY (id),
    CONSTRAINT auth_refresh_sessions_u1 UNIQUE (refresh_jti),
    CONSTRAINT auth_refresh_sessions_check_1 CHECK (expires_at > issued_at),
    CONSTRAINT auth_refresh_sessions_check_2 CHECK (rotated_at IS NULL OR rotated_at >= issued_at),
    CONSTRAINT auth_refresh_sessions_check_3 CHECK (revoked_at IS NULL OR revoked_at >= issued_at)
);

CREATE TABLE auth_challenges (
    id text NOT NULL,
    subject_type text NOT NULL,
    subject_id text NOT NULL,
    accommodation_id text,
    purpose text NOT NULL,
    secret_hash text NOT NULL,
    action_digest text,
    attempt_count integer NOT NULL DEFAULT 0,
    expires_at timestamptz NOT NULL,
    resend_available_at timestamptz NOT NULL,
    consumed_at timestamptz,
    invalidated_at timestamptz,
    created_at timestamptz NOT NULL,
    updated_at timestamptz NOT NULL,
    CONSTRAINT auth_challenges_pkey PRIMARY KEY (id),
    CONSTRAINT auth_challenges_check_1 CHECK (attempt_count >= 0),
    CONSTRAINT auth_challenges_check_2 CHECK (expires_at > created_at),
    CONSTRAINT auth_challenges_check_3 CHECK (resend_available_at >= created_at),
    CONSTRAINT auth_challenges_check_4 CHECK (consumed_at IS NULL OR consumed_at >= created_at),
    CONSTRAINT auth_challenges_check_5 CHECK (invalidated_at IS NULL OR invalidated_at >= created_at)
);

CREATE TABLE floors (
    id text NOT NULL,
    accommodation_id text NOT NULL,
    code text NOT NULL,
    name text NOT NULL,
    sort_order integer NOT NULL DEFAULT 0,
    is_active boolean NOT NULL DEFAULT true,
    created_at timestamptz NOT NULL,
    updated_at timestamptz NOT NULL,
    CONSTRAINT floors_pkey PRIMARY KEY (id),
    CONSTRAINT floors_u1 UNIQUE (accommodation_id, code),
    CONSTRAINT floors_u2 UNIQUE (id, accommodation_id)
);

CREATE TABLE room_statuses (
    id text NOT NULL,
    accommodation_id text NOT NULL,
    code text NOT NULL,
    name text NOT NULL,
    description text,
    sort_order integer NOT NULL DEFAULT 0,
    is_active boolean NOT NULL DEFAULT true,
    created_at timestamptz NOT NULL,
    updated_at timestamptz NOT NULL,
    CONSTRAINT room_statuses_pkey PRIMARY KEY (id),
    CONSTRAINT room_statuses_u1 UNIQUE (accommodation_id, code),
    CONSTRAINT room_statuses_u2 UNIQUE (id, accommodation_id),
    CONSTRAINT room_statuses_code_check CHECK (code IN ('READY', 'OCCUPIED', 'DIRTY', 'MAINTENANCE'))
);

CREATE TABLE room_types (
    id text NOT NULL,
    accommodation_id text NOT NULL,
    code text NOT NULL,
    name text NOT NULL,
    standard_adult integer NOT NULL,
    standard_children integer NOT NULL,
    max_adult integer NOT NULL,
    max_children integer NOT NULL,
    is_active boolean NOT NULL DEFAULT true,
    created_at timestamptz NOT NULL,
    updated_at timestamptz NOT NULL,
    CONSTRAINT room_types_pkey PRIMARY KEY (id),
    CONSTRAINT room_types_u1 UNIQUE (accommodation_id, code),
    CONSTRAINT room_types_u2 UNIQUE (id, accommodation_id),
    CONSTRAINT room_types_check_1 CHECK (standard_adult >= 0),
    CONSTRAINT room_types_check_2 CHECK (standard_children >= 0),
    CONSTRAINT room_types_check_3 CHECK (max_adult >= standard_adult),
    CONSTRAINT room_types_check_4 CHECK (max_children >= standard_children)
);

CREATE TABLE rooms (
    id text NOT NULL,
    accommodation_id text NOT NULL,
    code text NOT NULL,
    name text,
    room_type_id text NOT NULL,
    floor_id text NOT NULL,
    room_status_id text NOT NULL,
    is_active boolean NOT NULL DEFAULT true,
    created_at timestamptz NOT NULL,
    updated_at timestamptz NOT NULL,
    CONSTRAINT rooms_pkey PRIMARY KEY (id),
    CONSTRAINT rooms_u1 UNIQUE (accommodation_id, code),
    CONSTRAINT rooms_u2 UNIQUE (id, accommodation_id)
);

CREATE TABLE accommodation_staffs (
    id text NOT NULL,
    accommodation_id text NOT NULL,
    email text NOT NULL,
    name text NOT NULL,
    phone text,
    is_active boolean NOT NULL DEFAULT true,
    role_codes text[] NOT NULL DEFAULT '{}',
    permission_codes text[] NOT NULL DEFAULT '{}',
    created_at timestamptz NOT NULL,
    updated_at timestamptz NOT NULL,
    CONSTRAINT accommodation_staffs_pkey PRIMARY KEY (id),
    CONSTRAINT accommodation_staffs_u2 UNIQUE (id, accommodation_id)
);

-- Authentication owns staff credentials and short-lived, single-use pre-session tickets.
CREATE TABLE auth_staff_credentials (
    staff_id text PRIMARY KEY,
    accommodation_id text NOT NULL,
    password_hash text NOT NULL,
    created_at timestamptz NOT NULL,
    updated_at timestamptz NOT NULL,
    CONSTRAINT auth_staff_credentials_staff_scope_fk FOREIGN KEY (staff_id, accommodation_id)
        REFERENCES accommodation_staffs(id, accommodation_id) ON DELETE RESTRICT
);
CREATE TABLE auth_pending_logins (
    id text PRIMARY KEY,
    staff_id text NOT NULL,
    accommodation_id text NOT NULL,
    token_hash varchar(128) NOT NULL UNIQUE,
    credential_binding varchar(128) NOT NULL,
    created_at timestamptz NOT NULL,
    expires_at timestamptz NOT NULL,
    consumed_at timestamptz,
    CONSTRAINT auth_pending_logins_staff_scope_fk FOREIGN KEY (staff_id, accommodation_id)
        REFERENCES accommodation_staffs(id, accommodation_id) ON DELETE RESTRICT,
    CHECK (expires_at > created_at),
    CHECK (consumed_at IS NULL OR consumed_at >= created_at)
);
CREATE INDEX auth_pending_logins_staff_scope ON auth_pending_logins(accommodation_id, staff_id);
-- Staff email is globally unique, including inactive accounts.
CREATE UNIQUE INDEX accommodation_staffs_global_email ON accommodation_staffs(lower(btrim(email)));

CREATE TABLE staff_work_shifts (
    id text NOT NULL,
    accommodation_id text NOT NULL,
    staff_id text NOT NULL,
    started_at timestamptz NOT NULL,
    expected_end_at timestamptz NOT NULL,
    ended_at timestamptz,
    end_reason text,
    created_at timestamptz NOT NULL,
    updated_at timestamptz NOT NULL,
    CONSTRAINT staff_work_shifts_pkey PRIMARY KEY (id),
    CONSTRAINT staff_work_shifts_u1 UNIQUE (id, accommodation_id, staff_id),
    CONSTRAINT staff_work_shifts_check_1 CHECK (expected_end_at > started_at),
    CONSTRAINT staff_work_shifts_check_2 CHECK (ended_at IS NULL OR ended_at >= started_at)
);

CREATE TABLE staff_activities (
    id text NOT NULL,
    accommodation_id text NOT NULL,
    staff_id text NOT NULL,
    shift_id text,
    action text NOT NULL,
    target_type text NOT NULL,
    target_id text,
    details jsonb NOT NULL,
    occurred_at timestamptz NOT NULL,
    CONSTRAINT staff_activities_pkey PRIMARY KEY (id)
);

CREATE TABLE reservations (
    accommodation_id text NOT NULL,
    code varchar(8) NOT NULL,
    checkout_finalized_at timestamptz,
    id text NOT NULL,
    room_id text NOT NULL,
    expires_at timestamptz NOT NULL,
    starts_at timestamptz NULL,
    occupancy_applied_at timestamptz NULL,
    CONSTRAINT reservations_pkey PRIMARY KEY (id),
    CONSTRAINT reservations_accommodation_code_uq UNIQUE (accommodation_id, code),
    CONSTRAINT reservations_code_format CHECK (code ~ '^[A-Z0-9]{8}$'),
    CONSTRAINT reservations_u1 UNIQUE (id, room_id)
);
COMMENT ON COLUMN reservations.starts_at IS 'Guest access begins at this instant. NULL preserves legacy stays with no recorded arrival.';
COMMENT ON COLUMN reservations.occupancy_applied_at IS 'When this stay applied room occupancy; prevents repeated scheduled transitions.';
CREATE INDEX idx_reservations_pending_occupancy ON reservations (starts_at, id) WHERE occupancy_applied_at IS NULL AND starts_at IS NOT NULL;
CREATE INDEX reservations_pending_checkout_idx ON reservations (expires_at, id) WHERE checkout_finalized_at IS NULL;
CREATE INDEX idx_reservations_room_window ON reservations (room_id, starts_at, expires_at);

CREATE TABLE requests (
    id text NOT NULL,
    accommodation_id text NOT NULL,
    room_id text,
    reservation_id text,
    category text NOT NULL,
    content text NOT NULL,
    status text NOT NULL,
    created_by_staff_id text,
    origin text NOT NULL,
    owner_staff_id text,
    reminded_at timestamptz,
    escalated_at timestamptz,
    process_id text,
    process_version integer,
    case_id text,
    created_at timestamptz NOT NULL,
    updated_at timestamptz NOT NULL,
    CONSTRAINT requests_pkey PRIMARY KEY (id),
    CONSTRAINT requests_u1 UNIQUE (id, accommodation_id),
    CONSTRAINT requests_u2 UNIQUE (process_id, case_id),
    CONSTRAINT requests_check_1 CHECK (reservation_id IS NULL OR room_id IS NOT NULL),
    CONSTRAINT requests_check_2 CHECK (num_nonnulls(process_id, process_version, case_id) IN (0, 3)),
    -- Only guest-created requests are captured as a BPMN case (required when a guest creates one).
    CONSTRAINT requests_check_3 CHECK (
        case_id IS NULL OR (reservation_id IS NOT NULL AND created_by_staff_id IS NULL AND origin = 'manual'))
);

CREATE TABLE request_attachments (
    id text NOT NULL,
    accommodation_id text NOT NULL,
    request_id text NOT NULL,
    uploaded_by_staff_id text,
    uploaded_by_reservation_id text,
    purpose text NOT NULL,
    original_filename text,
    media_type text NOT NULL,
    size_bytes bigint NOT NULL,
    storage_key text NOT NULL,
    uploaded_at timestamptz NOT NULL,
    CONSTRAINT request_attachments_pkey PRIMARY KEY (id),
    CONSTRAINT request_attachments_check_1 CHECK (num_nonnulls(uploaded_by_staff_id, uploaded_by_reservation_id) = 1),
    CONSTRAINT request_attachments_check_2 CHECK (size_bytes > 0)
);

CREATE TABLE request_activities (
    id text NOT NULL,
    accommodation_id text NOT NULL,
    request_id text NOT NULL,
    actor_staff_id text,
    actor_reservation_id text,
    action text NOT NULL,
    details jsonb NOT NULL,
    occurred_at timestamptz NOT NULL,
    CONSTRAINT request_activities_pkey PRIMARY KEY (id),
    CONSTRAINT request_activities_check_1 CHECK (num_nonnulls(actor_staff_id, actor_reservation_id) <= 1)
);

CREATE TABLE communication_channels (
    id text NOT NULL,
    accommodation_id text NOT NULL,
    request_id text,
    name text NOT NULL,
    description text,
    sort_order integer NOT NULL DEFAULT 0,
    is_active boolean NOT NULL DEFAULT true,
    is_voice_open boolean NOT NULL DEFAULT false,
    created_by_staff_id text,
    created_at timestamptz NOT NULL,
    updated_at timestamptz NOT NULL,
    CONSTRAINT communication_channels_pkey PRIMARY KEY (id),
    CONSTRAINT communication_channels_u1 UNIQUE (request_id),
    CONSTRAINT communication_channels_u2 UNIQUE (id, accommodation_id)
);

CREATE TABLE communication_messages (
    id text NOT NULL,
    accommodation_id text NOT NULL,
    channel_id text NOT NULL,
    sender_staff_id text,
    sender_reservation_id text,
    body text,
    client_message_id text NOT NULL,
    original_payload_hash text NOT NULL DEFAULT '',
    created_at timestamptz NOT NULL,
    updated_at timestamptz NOT NULL,
    CONSTRAINT communication_messages_pkey PRIMARY KEY (id),
    CONSTRAINT communication_messages_u1 UNIQUE (channel_id, client_message_id),
    CONSTRAINT communication_messages_check_1 CHECK (num_nonnulls(sender_staff_id, sender_reservation_id) = 1)
);

CREATE TABLE communication_message_attachments (
    id text NOT NULL,
    message_id text NOT NULL,
    media_type text NOT NULL,
    original_filename text,
    size_bytes bigint NOT NULL,
    storage_key text NOT NULL,
    created_at timestamptz NOT NULL,
    CONSTRAINT communication_message_attachments_pkey PRIMARY KEY (id),
    CONSTRAINT communication_message_attachments_check_1 CHECK (size_bytes > 0)
);

CREATE TABLE voice_sessions (
    id text NOT NULL,
    accommodation_id text NOT NULL,
    channel_id text NOT NULL,
    staff_id text NOT NULL,
    joined_at timestamptz NOT NULL,
    left_at timestamptz,
    last_seen_at timestamptz NOT NULL,
    provider_identity text,
    token_expires_at timestamptz,
    removed_at timestamptz,
    CONSTRAINT voice_sessions_pkey PRIMARY KEY (id),
    CONSTRAINT voice_sessions_check_1 CHECK (left_at IS NULL OR left_at >= joined_at),
    CONSTRAINT voice_sessions_check_2 CHECK (last_seen_at >= joined_at)
);

CREATE TABLE business_policies (
    id text NOT NULL,
    accommodation_id text NOT NULL,
    key text NOT NULL,
    value jsonb NOT NULL,
    created_at timestamptz NOT NULL,
    updated_at timestamptz NOT NULL,
    CONSTRAINT business_policies_pkey PRIMARY KEY (id),
    CONSTRAINT business_policies_u1 UNIQUE (accommodation_id, key)
);

CREATE TABLE system_flags (
    id text NOT NULL,
    accommodation_id text NOT NULL,
    key text NOT NULL,
    enabled boolean NOT NULL,
    created_at timestamptz NOT NULL,
    updated_at timestamptz NOT NULL,
    CONSTRAINT system_flags_pkey PRIMARY KEY (id),
    CONSTRAINT system_flags_u1 UNIQUE (accommodation_id, key)
);

CREATE TABLE integration_configs (
    id text NOT NULL,
    accommodation_id text NOT NULL,
    provider text NOT NULL,
    endpoint text NOT NULL,
    enabled boolean NOT NULL,
    settings jsonb NOT NULL,
    secret_ref text,
    created_at timestamptz NOT NULL,
    updated_at timestamptz NOT NULL,
    CONSTRAINT integration_configs_pkey PRIMARY KEY (id),
    CONSTRAINT integration_configs_u1 UNIQUE (accommodation_id, provider)
);

-- Analytics owns the BPMN process catalog: id is the BPMN XML process id, one active version per process.
CREATE TABLE bpmn_processes (
    id text NOT NULL,
    version integer NOT NULL,
    bpmn_file xml NOT NULL,
    name text NOT NULL,
    description text,
    is_active boolean NOT NULL DEFAULT true,
    created_at timestamptz NOT NULL,
    updated_at timestamptz NOT NULL,
    CONSTRAINT bpmn_processes_pkey PRIMARY KEY (id, version),
    CONSTRAINT bpmn_processes_check_1 CHECK (version > 0)
);
CREATE UNIQUE INDEX bpmn_processes_u1 ON bpmn_processes (id) WHERE is_active = true;

-- Analytics owns the durable DiFlow event log; unsent rows are the delivery queue.
-- (process_id, process_version) references bpmn_processes; element_id and incoming_flow_ids are ids in that BPMN.
-- lifecycle values are the XES standard lifecycle transitions used by DiFlow.
CREATE TABLE diflow_outbox (
    event_id text NOT NULL,
    client_source text NOT NULL,
    accommodation_id text NOT NULL,
    schema_version text NOT NULL,
    process_id text NOT NULL,
    process_version integer NOT NULL,
    case_id text NOT NULL,
    sequence integer NOT NULL,
    element_id text NOT NULL,
    element_instance_id text NOT NULL,
    lifecycle text NOT NULL,
    incoming_flow_ids text[] NOT NULL DEFAULT '{}',
    occurred_at timestamptz NOT NULL,
    actor_id text,
    attributes jsonb NOT NULL DEFAULT '{}',
    attempt_count integer NOT NULL DEFAULT 0,
    next_attempt_at timestamptz NOT NULL,
    sent_at timestamptz,
    failed_at timestamptz,
    created_at timestamptz NOT NULL,
    updated_at timestamptz NOT NULL,
    CONSTRAINT diflow_outbox_pkey PRIMARY KEY (event_id),
    CONSTRAINT diflow_outbox_u1 UNIQUE (process_id, case_id, sequence),
    CONSTRAINT diflow_outbox_check_1 CHECK (sequence > 0),
    CONSTRAINT diflow_outbox_check_2 CHECK (lifecycle IN (
        'SCHEDULE', 'ASSIGN', 'REASSIGN', 'START', 'SUSPEND', 'RESUME',
        'COMPLETE', 'WITHDRAW', 'ATE_ABORT', 'PI_ABORT')),
    CONSTRAINT diflow_outbox_check_3 CHECK (
        lifecycle IN ('SCHEDULE', 'START', 'COMPLETE') OR cardinality(incoming_flow_ids) = 0),
    CONSTRAINT diflow_outbox_check_4 CHECK (cardinality(incoming_flow_ids) <= 64),
    CONSTRAINT diflow_outbox_check_5 CHECK (jsonb_typeof(attributes) = 'object'),
    CONSTRAINT diflow_outbox_check_6 CHECK (attempt_count >= 0),
    CONSTRAINT diflow_outbox_check_7 CHECK (num_nonnulls(sent_at, failed_at) <= 1),
    CONSTRAINT diflow_outbox_check_8 CHECK (sent_at IS NULL OR sent_at >= created_at),
    CONSTRAINT diflow_outbox_check_9 CHECK (failed_at IS NULL OR failed_at >= created_at)
)
-- Delivery updates move rows out of diflow_outbox_due (never HOT); vacuum early so due scans do not walk dead entries.
WITH (autovacuum_vacuum_scale_factor = 0.01, autovacuum_analyze_scale_factor = 0.01);
CREATE INDEX diflow_outbox_due ON diflow_outbox (next_attempt_at, event_id)
    WHERE sent_at IS NULL AND failed_at IS NULL;
CREATE INDEX diflow_outbox_scope_timeline ON diflow_outbox (accommodation_id, occurred_at, event_id);

-- Partial uniqueness from the ERD.
CREATE UNIQUE INDEX staff_work_shifts_u2 ON staff_work_shifts (accommodation_id, staff_id) WHERE ended_at IS NULL;
CREATE INDEX auth_refresh_sessions_work_shift ON auth_refresh_sessions(work_shift_id) WHERE work_shift_id IS NOT NULL;
CREATE INDEX staff_work_shifts_due ON staff_work_shifts(expected_end_at, id) WHERE ended_at IS NULL;
CREATE INDEX staff_activities_scope_cursor ON staff_activities(accommodation_id, occurred_at DESC, id DESC);
CREATE INDEX staff_activities_staff_cursor ON staff_activities(accommodation_id, staff_id, occurred_at DESC, id DESC);
ALTER TABLE auth_refresh_sessions ADD CONSTRAINT auth_refresh_sessions_work_shift_scope_fk
    FOREIGN KEY (work_shift_id, accommodation_id, subject_id) REFERENCES staff_work_shifts(id, accommodation_id, staff_id) ON DELETE RESTRICT;
ALTER TABLE auth_refresh_sessions ADD CONSTRAINT auth_refresh_sessions_work_shift_subject_check
    CHECK(work_shift_id IS NULL OR (subject_type = 'STAFF' AND accommodation_id IS NOT NULL));
CREATE UNIQUE INDEX voice_sessions_u1 ON voice_sessions (staff_id, channel_id) WHERE left_at IS NULL;

-- Foreign keys retain the source register IDs and delete actions.
-- F01
ALTER TABLE accommodations ADD CONSTRAINT accommodations_f01
    FOREIGN KEY (owner_id) REFERENCES accommodation_owner (id) ON DELETE RESTRICT;

-- F02
ALTER TABLE auth_refresh_sessions ADD CONSTRAINT auth_refresh_sessions_f02
    FOREIGN KEY (accommodation_id) REFERENCES accommodations (id) ON DELETE RESTRICT;

-- F03
ALTER TABLE auth_challenges ADD CONSTRAINT auth_challenges_f03
    FOREIGN KEY (accommodation_id) REFERENCES accommodations (id) ON DELETE RESTRICT;

-- F04
ALTER TABLE floors ADD CONSTRAINT floors_f04
    FOREIGN KEY (accommodation_id) REFERENCES accommodations (id) ON DELETE RESTRICT;

-- F05
ALTER TABLE room_statuses ADD CONSTRAINT room_statuses_f05
    FOREIGN KEY (accommodation_id) REFERENCES accommodations (id) ON DELETE RESTRICT;

-- F06
ALTER TABLE room_types ADD CONSTRAINT room_types_f06
    FOREIGN KEY (accommodation_id) REFERENCES accommodations (id) ON DELETE RESTRICT;

-- F07
ALTER TABLE rooms ADD CONSTRAINT rooms_f07
    FOREIGN KEY (accommodation_id) REFERENCES accommodations (id) ON DELETE RESTRICT;

-- F08
ALTER TABLE accommodation_staffs ADD CONSTRAINT accommodation_staffs_f08
    FOREIGN KEY (accommodation_id) REFERENCES accommodations (id) ON DELETE RESTRICT;

-- F09
ALTER TABLE staff_work_shifts ADD CONSTRAINT staff_work_shifts_f09
    FOREIGN KEY (accommodation_id) REFERENCES accommodations (id) ON DELETE RESTRICT;

-- F10
ALTER TABLE staff_activities ADD CONSTRAINT staff_activities_f10
    FOREIGN KEY (accommodation_id) REFERENCES accommodations (id) ON DELETE RESTRICT;

-- F11
ALTER TABLE requests ADD CONSTRAINT requests_f11
    FOREIGN KEY (accommodation_id) REFERENCES accommodations (id) ON DELETE RESTRICT;

-- F13
ALTER TABLE request_attachments ADD CONSTRAINT request_attachments_f13
    FOREIGN KEY (accommodation_id) REFERENCES accommodations (id) ON DELETE RESTRICT;

-- F14
ALTER TABLE request_activities ADD CONSTRAINT request_activities_f14
    FOREIGN KEY (accommodation_id) REFERENCES accommodations (id) ON DELETE RESTRICT;

-- F15
ALTER TABLE communication_channels ADD CONSTRAINT communication_channels_f15
    FOREIGN KEY (accommodation_id) REFERENCES accommodations (id) ON DELETE RESTRICT;

-- F16
ALTER TABLE communication_messages ADD CONSTRAINT communication_messages_f16
    FOREIGN KEY (accommodation_id) REFERENCES accommodations (id) ON DELETE RESTRICT;

-- F17
ALTER TABLE voice_sessions ADD CONSTRAINT voice_sessions_f17
    FOREIGN KEY (accommodation_id) REFERENCES accommodations (id) ON DELETE RESTRICT;

-- F18
ALTER TABLE business_policies ADD CONSTRAINT business_policies_f18
    FOREIGN KEY (accommodation_id) REFERENCES accommodations (id) ON DELETE RESTRICT;

-- F19
ALTER TABLE system_flags ADD CONSTRAINT system_flags_f19
    FOREIGN KEY (accommodation_id) REFERENCES accommodations (id) ON DELETE RESTRICT;

-- F20
ALTER TABLE integration_configs ADD CONSTRAINT integration_configs_f20
    FOREIGN KEY (accommodation_id) REFERENCES accommodations (id) ON DELETE RESTRICT;

-- F23
ALTER TABLE rooms ADD CONSTRAINT rooms_f23
    FOREIGN KEY (floor_id, accommodation_id) REFERENCES floors (id, accommodation_id) ON DELETE RESTRICT;

-- F24
ALTER TABLE rooms ADD CONSTRAINT rooms_f24
    FOREIGN KEY (room_type_id, accommodation_id) REFERENCES room_types (id, accommodation_id) ON DELETE RESTRICT;

-- F25
ALTER TABLE rooms ADD CONSTRAINT rooms_f25
    FOREIGN KEY (room_status_id, accommodation_id) REFERENCES room_statuses (id, accommodation_id) ON DELETE RESTRICT;

-- F26
ALTER TABLE staff_work_shifts ADD CONSTRAINT staff_work_shifts_f26
    FOREIGN KEY (staff_id, accommodation_id) REFERENCES accommodation_staffs (id, accommodation_id) ON DELETE RESTRICT;

-- F27
ALTER TABLE staff_activities ADD CONSTRAINT staff_activities_f27
    FOREIGN KEY (staff_id, accommodation_id) REFERENCES accommodation_staffs (id, accommodation_id) ON DELETE RESTRICT;

-- F28
ALTER TABLE requests ADD CONSTRAINT requests_f28
    FOREIGN KEY (room_id, accommodation_id) REFERENCES rooms (id, accommodation_id) ON DELETE RESTRICT;

-- F29
ALTER TABLE requests ADD CONSTRAINT requests_f29
    FOREIGN KEY (created_by_staff_id, accommodation_id) REFERENCES accommodation_staffs (id, accommodation_id) ON DELETE RESTRICT;

-- F30
ALTER TABLE requests ADD CONSTRAINT requests_f30
    FOREIGN KEY (owner_staff_id, accommodation_id) REFERENCES accommodation_staffs (id, accommodation_id) ON DELETE RESTRICT;

-- F32
ALTER TABLE request_attachments ADD CONSTRAINT request_attachments_f32
    FOREIGN KEY (uploaded_by_staff_id, accommodation_id) REFERENCES accommodation_staffs (id, accommodation_id) ON DELETE RESTRICT;

-- F33
ALTER TABLE request_activities ADD CONSTRAINT request_activities_f33
    FOREIGN KEY (actor_staff_id, accommodation_id) REFERENCES accommodation_staffs (id, accommodation_id) ON DELETE RESTRICT;

-- F34
ALTER TABLE communication_channels ADD CONSTRAINT communication_channels_f34
    FOREIGN KEY (created_by_staff_id, accommodation_id) REFERENCES accommodation_staffs (id, accommodation_id) ON DELETE RESTRICT;

-- F35
ALTER TABLE communication_messages ADD CONSTRAINT communication_messages_f35
    FOREIGN KEY (sender_staff_id, accommodation_id) REFERENCES accommodation_staffs (id, accommodation_id) ON DELETE RESTRICT;

-- F36
ALTER TABLE voice_sessions ADD CONSTRAINT voice_sessions_f36
    FOREIGN KEY (staff_id, accommodation_id) REFERENCES accommodation_staffs (id, accommodation_id) ON DELETE RESTRICT;

-- F38
ALTER TABLE request_attachments ADD CONSTRAINT request_attachments_f38
    FOREIGN KEY (request_id, accommodation_id) REFERENCES requests (id, accommodation_id) ON DELETE CASCADE;

-- F39
ALTER TABLE request_activities ADD CONSTRAINT request_activities_f39
    FOREIGN KEY (request_id, accommodation_id) REFERENCES requests (id, accommodation_id) ON DELETE CASCADE;

-- F40
ALTER TABLE communication_channels ADD CONSTRAINT communication_channels_f40
    FOREIGN KEY (request_id, accommodation_id) REFERENCES requests (id, accommodation_id) ON DELETE CASCADE;

-- F41
ALTER TABLE communication_messages ADD CONSTRAINT communication_messages_f41
    FOREIGN KEY (channel_id, accommodation_id) REFERENCES communication_channels (id, accommodation_id) ON DELETE CASCADE;

-- F42
ALTER TABLE voice_sessions ADD CONSTRAINT voice_sessions_f42
    FOREIGN KEY (channel_id, accommodation_id) REFERENCES communication_channels (id, accommodation_id) ON DELETE CASCADE;

-- F43
ALTER TABLE staff_activities ADD CONSTRAINT staff_activities_f43
    FOREIGN KEY (shift_id, accommodation_id, staff_id) REFERENCES staff_work_shifts (id, accommodation_id, staff_id) ON DELETE RESTRICT;

-- F44
ALTER TABLE reservations ADD CONSTRAINT reservations_f44
    FOREIGN KEY (room_id) REFERENCES rooms (id) ON DELETE RESTRICT;

-- F45
ALTER TABLE requests ADD CONSTRAINT requests_f45
    FOREIGN KEY (reservation_id, room_id) REFERENCES reservations (id, room_id) ON DELETE RESTRICT;

-- F46
ALTER TABLE request_attachments ADD CONSTRAINT request_attachments_f46
    FOREIGN KEY (uploaded_by_reservation_id) REFERENCES reservations (id) ON DELETE RESTRICT;

-- F47
ALTER TABLE request_activities ADD CONSTRAINT request_activities_f47
    FOREIGN KEY (actor_reservation_id) REFERENCES reservations (id) ON DELETE RESTRICT;

-- F48
ALTER TABLE communication_messages ADD CONSTRAINT communication_messages_f48
    FOREIGN KEY (sender_reservation_id) REFERENCES reservations (id) ON DELETE RESTRICT;

-- F49
ALTER TABLE communication_message_attachments ADD CONSTRAINT communication_message_attachments_f49
    FOREIGN KEY (message_id) REFERENCES communication_messages (id) ON DELETE CASCADE;

-- F52
ALTER TABLE diflow_outbox ADD CONSTRAINT diflow_outbox_f52
    FOREIGN KEY (accommodation_id) REFERENCES accommodations (id) ON DELETE RESTRICT;

-- F53
ALTER TABLE diflow_outbox ADD CONSTRAINT diflow_outbox_f53
    FOREIGN KEY (process_id, process_version) REFERENCES bpmn_processes (id, version) ON DELETE RESTRICT;

-- F54
ALTER TABLE requests ADD CONSTRAINT requests_f54
    FOREIGN KEY (process_id, process_version) REFERENCES bpmn_processes (id, version) ON DELETE RESTRICT;

-- Application-resolved references from the ERD.
-- auth_challenges: L04 LREF (subject_id) → admins (id) 0..N → 0..1 · application-resolved
-- auth_challenges: L05 LREF (subject_id) → accommodation_owner (id) 0..N → 0..1 · application-resolved
-- auth_challenges: L06 LREF (subject_id) → accommodation_staffs (id) 0..N → 0..1 · application-resolved
-- auth_refresh_sessions: L01 LREF (subject_id) → admins (id) 0..N → 0..1 · application-resolved
-- auth_refresh_sessions: L02 LREF (subject_id) → accommodation_owner (id) 0..N → 0..1 · application-resolved
-- auth_refresh_sessions: L03 LREF (subject_id) → accommodation_staffs (id) 0..N → 0..1 · application-resolved
-- auth_refresh_sessions: L07 LREF (replaced_by_jti) → auth_refresh_sessions (refresh_jti) 0..N → 0..1 · application-resolved
-- diflow_outbox: L10 LREF (actor_id) → admins (id) 0..N → 0..1 · resolved through client_source
-- diflow_outbox: L11 LREF (actor_id) → accommodation_owner (id) 0..N → 0..1 · resolved through client_source
-- diflow_outbox: L12 LREF (actor_id) → accommodation_staffs (id) 0..N → 0..1 · resolved through client_source
-- diflow_outbox: L13 LREF (actor_id) → reservations (id) 0..N → 0..1 · resolved through client_source
-- staff_activities: L14 LREF (target_id) → rooms (id) 0..N → 0..1 · application-resolved
-- staff_activities: L15 LREF (target_id) → reservations (id) 0..N → 0..1 · application-resolved
-- staff_activities: L16 LREF (target_id) → accommodation_staffs (id) 0..N → 0..1 · application-resolved
-- staff_activities: L17 LREF (target_id) → communication_channels (id) 0..N → 0..1 · application-resolved

-- Existing Hello World teaching example, outside the 28-table business ERD.
-- Retained legacy table; no current runtime mapping or seed data.
CREATE TABLE authentication_greeting_templates (
    code varchar(255) NOT NULL,
    salutation varchar(255) NOT NULL,
    CONSTRAINT authentication_greeting_templates_pkey PRIMARY KEY (code)
);

-- Application transaction invariants (not expressible as row CHECK constraints):
-- * A communication message must have content or attachments when the transaction completes.
-- * Guest ticket/message access must match the reservation and its expiration.
-- * Ending a stay updates the reservation, room and activities atomically.
-- * Polymorphic subject, actor, process and target references are resolved in application code.
-- * A diflow_outbox row is written in the business transaction, is immutable except delivery columns and is never purged;
--   sequence is gap-free per case, and element/flow ids are the ones of its bpmn_processes version.

-- BPMN process catalog. Process rows are production data, not fixtures.
INSERT INTO bpmn_processes (id, version, bpmn_file, name, description, is_active, created_at, updated_at) VALUES
('Process_GuestServiceRequest', 1, $bpmn$<?xml version="1.0" encoding="UTF-8"?>
<bpmn:definitions xmlns:bpmn="http://www.omg.org/spec/BPMN/20100524/MODEL" xmlns:bpmndi="http://www.omg.org/spec/BPMN/20100524/DI" xmlns:dc="http://www.omg.org/spec/DD/20100524/DC" xmlns:di="http://www.omg.org/spec/DD/20100524/DI" id="Definitions_1" targetNamespace="http://bpmn.io/schema/bpmn">
  <bpmn:collaboration id="Collaboration_0">
    <bpmn:participant id="Participant_GuestServiceRequest" name="Quy trình Tiếp nhận và Xử lý Yêu cầu Dịch vụ Phòng (Housekeeping)" processRef="Process_GuestServiceRequest" />
  </bpmn:collaboration>
  <bpmn:process id="Process_GuestServiceRequest" isExecutable="true">
    <bpmn:laneSet id="LaneSet_1">
      <bpmn:lane id="Lane_Guest" name="Khách hàng (Quest)">
        <bpmn:flowNodeRef>Gateway_MergeRequestInput</bpmn:flowNodeRef>
        <bpmn:flowNodeRef>Task_RecordVoiceRequest</bpmn:flowNodeRef>
        <bpmn:flowNodeRef>Gateway_InputMethod</bpmn:flowNodeRef>
        <bpmn:flowNodeRef>Task_BeginRequest</bpmn:flowNodeRef>
        <bpmn:flowNodeRef>StartEvent_ServiceNeeded</bpmn:flowNodeRef>
        <bpmn:flowNodeRef>Task_NotifyGuestCompletion</bpmn:flowNodeRef>
        <bpmn:flowNodeRef>EndEvent_RequestCompleted</bpmn:flowNodeRef>
        <bpmn:flowNodeRef>Task_TypeTextRequest</bpmn:flowNodeRef>
      </bpmn:lane>
      <bpmn:lane id="Lane_Reception" name="Lễ Tân (Receptions)">
        <bpmn:flowNodeRef>Task_ReceptionAssignStaff</bpmn:flowNodeRef>
      </bpmn:lane>
      <bpmn:lane id="Lane_Housekeeping" name="Nhân viên buồng (Housekeeper)">
        <bpmn:flowNodeRef>Task_LocateRoomAndFilterStaff</bpmn:flowNodeRef>
        <bpmn:flowNodeRef>Task_BroadcastRequest</bpmn:flowNodeRef>
        <bpmn:flowNodeRef>Gateway_AwaitFirstClaim</bpmn:flowNodeRef>
        <bpmn:flowNodeRef>Timer_ReminderDue</bpmn:flowNodeRef>
        <bpmn:flowNodeRef>Task_SendReminder</bpmn:flowNodeRef>
        <bpmn:flowNodeRef>Task_PerformService</bpmn:flowNodeRef>
        <bpmn:flowNodeRef>Timer_EscalationDue</bpmn:flowNodeRef>
        <bpmn:flowNodeRef>Gateway_AwaitSecondClaim</bpmn:flowNodeRef>
        <bpmn:flowNodeRef>Event_TaskClaimed</bpmn:flowNodeRef>
      </bpmn:lane>
    </bpmn:laneSet>
    <bpmn:sequenceFlow id="Flow_1" sourceRef="StartEvent_ServiceNeeded" targetRef="Task_BeginRequest" />
    <bpmn:sequenceFlow id="Flow_2" sourceRef="Task_BeginRequest" targetRef="Gateway_InputMethod" />
    <bpmn:sequenceFlow id="Flow_3" name="Có (Thu âm)" sourceRef="Gateway_InputMethod" targetRef="Task_RecordVoiceRequest" />
    <bpmn:sequenceFlow id="Flow_4" name="Không (Gõ chữ)" sourceRef="Gateway_InputMethod" targetRef="Task_TypeTextRequest" />
    <bpmn:sequenceFlow id="Flow_5" sourceRef="Task_RecordVoiceRequest" targetRef="Gateway_MergeRequestInput" />
    <bpmn:sequenceFlow id="Flow_6" sourceRef="Task_TypeTextRequest" targetRef="Gateway_MergeRequestInput" />
    <bpmn:sequenceFlow id="Flow_7" sourceRef="Gateway_MergeRequestInput" targetRef="Task_LocateRoomAndFilterStaff" />
    <bpmn:sequenceFlow id="Flow_8" sourceRef="Task_LocateRoomAndFilterStaff" targetRef="Task_BroadcastRequest" />
    <bpmn:sequenceFlow id="Flow_9" sourceRef="Task_BroadcastRequest" targetRef="Gateway_AwaitFirstClaim" />
    <bpmn:sequenceFlow id="Flow_10" sourceRef="Gateway_AwaitFirstClaim" targetRef="Event_TaskClaimed" />
    <bpmn:sequenceFlow id="Flow_11" sourceRef="Gateway_AwaitFirstClaim" targetRef="Timer_ReminderDue" />
    <bpmn:sequenceFlow id="Flow_12" sourceRef="Event_TaskClaimed" targetRef="Task_PerformService" />
    <bpmn:sequenceFlow id="Flow_13" sourceRef="Timer_ReminderDue" targetRef="Task_SendReminder" />
    <bpmn:sequenceFlow id="Flow_14" sourceRef="Task_SendReminder" targetRef="Gateway_AwaitSecondClaim" />
    <bpmn:sequenceFlow id="Flow_15" name="nhận việc" sourceRef="Gateway_AwaitSecondClaim" targetRef="Event_TaskClaimed" />
    <bpmn:sequenceFlow id="Flow_16" name="Chờ thêm 5 phút" sourceRef="Gateway_AwaitSecondClaim" targetRef="Timer_EscalationDue" />
    <bpmn:sequenceFlow id="Flow_18" sourceRef="Timer_EscalationDue" targetRef="Task_ReceptionAssignStaff" />
    <bpmn:sequenceFlow id="Flow_23" sourceRef="Task_PerformService" targetRef="Task_NotifyGuestCompletion" />
    <bpmn:sequenceFlow id="Flow_24" sourceRef="Task_NotifyGuestCompletion" targetRef="EndEvent_RequestCompleted" />
    <bpmn:exclusiveGateway id="Gateway_MergeRequestInput" name="Hợp luồng tiếp nhận" />
    <bpmn:userTask id="Task_RecordVoiceRequest" name="Nhấn nút giữ thu âm và nói nội dung yêu cầu" />
    <bpmn:exclusiveGateway id="Gateway_InputMethod" name="Khách chọn gửi bằng Voice?" />
    <bpmn:userTask id="Task_BeginRequest" name="Khách bắt đầu nhập yêu cầu dịch vụ" />
    <bpmn:startEvent id="StartEvent_ServiceNeeded" name="Phát sinh nhu cầu dọn phòng/dịch vụ" />
    <bpmn:serviceTask id="Task_LocateRoomAndFilterStaff" name="Hệ thống định vị phòng và lọc danh sách nhân viên khả dĩ" />
    <bpmn:serviceTask id="Task_BroadcastRequest" name="Broadcast thông minh: Chờ nhân viên nhận việc" />
    <bpmn:eventBasedGateway id="Gateway_AwaitFirstClaim" name="Chờ phản hồi trong 5 phút" />
    <bpmn:intermediateCatchEvent id="Timer_ReminderDue" name="Hết 5 phút">
      <bpmn:timerEventDefinition>
        <bpmn:timeDuration>PT5M</bpmn:timeDuration>
      </bpmn:timerEventDefinition>
    </bpmn:intermediateCatchEvent>
    <bpmn:serviceTask id="Task_SendReminder" name="Bắn thông báo nhắc nhở nhóm buồng phòng" />
    <bpmn:userTask id="Task_PerformService" name="Nhân viên di chuyển tới phòng và thực hiện dọn dẹp/ cấp đồ">
      <bpmn:incoming>Flow_12</bpmn:incoming>
      <bpmn:incoming>Flow_17</bpmn:incoming>
    </bpmn:userTask>
    <bpmn:intermediateCatchEvent id="Timer_EscalationDue" name="Thêm 5 phút vẫn chưa ai nhận">
      <bpmn:timerEventDefinition>
        <bpmn:timeDuration>PT5M</bpmn:timeDuration>
      </bpmn:timerEventDefinition>
    </bpmn:intermediateCatchEvent>
    <bpmn:userTask id="Task_ReceptionAssignStaff" name="Lễ tân nhận Alarm: Chỉ định bắt buộc nhân viên cụ thể">
      <bpmn:outgoing>Flow_17</bpmn:outgoing>
    </bpmn:userTask>
    <bpmn:eventBasedGateway id="Gateway_AwaitSecondClaim" />
    <bpmn:intermediateCatchEvent id="Event_TaskClaimed" name="Có nhân viên nhận việc">
      <bpmn:incoming>Flow_15</bpmn:incoming>
      <bpmn:messageEventDefinition />
    </bpmn:intermediateCatchEvent>
    <bpmn:userTask id="Task_NotifyGuestCompletion" name="Khách nhận thông báo dịch vụ hoàn tất kèm đánh giá" />
    <bpmn:endEvent id="EndEvent_RequestCompleted" name="Yêu cầu hoàn tất thành công" />
    <bpmn:userTask id="Task_TypeTextRequest" name="Gõ nội dung yêu cầu dịch vụ vào ô văn bản" />
    <bpmn:sequenceFlow id="Flow_17" sourceRef="Task_ReceptionAssignStaff" targetRef="Task_PerformService" />
  </bpmn:process>
  <bpmndi:BPMNDiagram id="BPMNDiagram_1">
    <bpmndi:BPMNPlane id="BPMNPlane_1" bpmnElement="Collaboration_0">
      <bpmndi:BPMNShape id="Participant_GuestServiceRequest_di" bpmnElement="Participant_GuestServiceRequest" isHorizontal="true">
        <dc:Bounds x="120" y="80" width="1800" height="840" />
      </bpmndi:BPMNShape>
      <bpmndi:BPMNShape id="Lane_Housekeeping_di" bpmnElement="Lane_Housekeeping" isHorizontal="true">
        <dc:Bounds x="150" y="620" width="1770" height="300" />
      </bpmndi:BPMNShape>
      <bpmndi:BPMNShape id="Lane_Reception_di" bpmnElement="Lane_Reception" isHorizontal="true">
        <dc:Bounds x="150" y="380" width="1770" height="240" />
      </bpmndi:BPMNShape>
      <bpmndi:BPMNShape id="Lane_Guest_di" bpmnElement="Lane_Guest" isHorizontal="true">
        <dc:Bounds x="150" y="80" width="1770" height="300" />
      </bpmndi:BPMNShape>
      <bpmndi:BPMNShape id="Gateway_MergeRequestInput_di" bpmnElement="Gateway_MergeRequestInput" isMarkerVisible="true">
        <dc:Bounds x="675" y="183" width="50" height="50" />
        <bpmndi:BPMNLabel>
          <dc:Bounds x="591.5" y="194" width="73" height="27" />
        </bpmndi:BPMNLabel>
      </bpmndi:BPMNShape>
      <bpmndi:BPMNShape id="Task_RecordVoiceRequest_di" bpmnElement="Task_RecordVoiceRequest">
        <dc:Bounds x="530" y="100" width="100" height="80" />
      </bpmndi:BPMNShape>
      <bpmndi:BPMNShape id="Gateway_InputMethod_di" bpmnElement="Gateway_InputMethod" isMarkerVisible="true">
        <dc:Bounds x="425" y="183" width="50" height="50" />
        <bpmndi:BPMNLabel>
          <dc:Bounds x="485" y="194" width="78" height="27" />
        </bpmndi:BPMNLabel>
      </bpmndi:BPMNShape>
      <bpmndi:BPMNShape id="Task_BeginRequest_di" bpmnElement="Task_BeginRequest">
        <dc:Bounds x="280" y="168" width="100" height="80" />
      </bpmndi:BPMNShape>
      <bpmndi:BPMNShape id="StartEvent_ServiceNeeded_di" bpmnElement="StartEvent_ServiceNeeded">
        <dc:Bounds x="200" y="190" width="36" height="36" />
      </bpmndi:BPMNShape>
      <bpmndi:BPMNShape id="Task_LocateRoomAndFilterStaff_di" bpmnElement="Task_LocateRoomAndFilterStaff">
        <dc:Bounds x="700" y="700" width="100" height="80" />
      </bpmndi:BPMNShape>
      <bpmndi:BPMNShape id="Task_BroadcastRequest_di" bpmnElement="Task_BroadcastRequest">
        <dc:Bounds x="825" y="700" width="100" height="80" />
      </bpmndi:BPMNShape>
      <bpmndi:BPMNShape id="Gateway_AwaitFirstClaim_di" bpmnElement="Gateway_AwaitFirstClaim" isMarkerVisible="true">
        <dc:Bounds x="955" y="715" width="50" height="50" />
        <bpmndi:BPMNLabel>
          <dc:Bounds x="996" y="746.5" width="68" height="27" />
        </bpmndi:BPMNLabel>
      </bpmndi:BPMNShape>
      <bpmndi:BPMNShape id="Timer_ReminderDue_di" bpmnElement="Timer_ReminderDue">
        <dc:Bounds x="1062" y="662" width="36" height="36" />
        <bpmndi:BPMNLabel>
          <dc:Bounds x="1054" y="638" width="52" height="14" />
        </bpmndi:BPMNLabel>
      </bpmndi:BPMNShape>
      <bpmndi:BPMNShape id="Task_SendReminder_di" bpmnElement="Task_SendReminder">
        <dc:Bounds x="1145" y="645" width="110" height="70" />
      </bpmndi:BPMNShape>
      <bpmndi:BPMNShape id="Task_PerformService_di" bpmnElement="Task_PerformService">
        <dc:Bounds x="1680" y="780" width="100" height="80" />
      </bpmndi:BPMNShape>
      <bpmndi:BPMNShape id="Timer_EscalationDue_di" bpmnElement="Timer_EscalationDue">
        <dc:Bounds x="1402" y="662" width="36" height="36" />
        <bpmndi:BPMNLabel>
          <dc:Bounds x="1379" y="698" width="82" height="27" />
        </bpmndi:BPMNLabel>
      </bpmndi:BPMNShape>
      <bpmndi:BPMNShape id="Task_ReceptionAssignStaff_di" bpmnElement="Task_ReceptionAssignStaff">
        <dc:Bounds x="1360" y="450" width="120" height="80" />
      </bpmndi:BPMNShape>
      <bpmndi:BPMNShape id="Gateway_AwaitSecondClaim_di" bpmnElement="Gateway_AwaitSecondClaim" isMarkerVisible="true">
        <dc:Bounds x="1315" y="655" width="50" height="50" />
        <bpmndi:BPMNLabel>
          <dc:Bounds x="1228" y="570" width="84" height="40" />
        </bpmndi:BPMNLabel>
      </bpmndi:BPMNShape>
      <bpmndi:BPMNShape id="Event_TaskClaimed_di" bpmnElement="Event_TaskClaimed">
        <dc:Bounds x="1322" y="802" width="36" height="36" />
        <bpmndi:BPMNLabel>
          <dc:Bounds x="1307" y="848" width="65" height="27" />
        </bpmndi:BPMNLabel>
      </bpmndi:BPMNShape>
      <bpmndi:BPMNShape id="Task_NotifyGuestCompletion_di" bpmnElement="Task_NotifyGuestCompletion">
        <dc:Bounds x="1680" y="190" width="100" height="80" />
      </bpmndi:BPMNShape>
      <bpmndi:BPMNShape id="EndEvent_RequestCompleted_di" bpmnElement="EndEvent_RequestCompleted">
        <dc:Bounds x="1842" y="212" width="36" height="36" />
        <bpmndi:BPMNLabel>
          <dc:Bounds x="1818" y="248" width="84" height="27" />
        </bpmndi:BPMNLabel>
      </bpmndi:BPMNShape>
      <bpmndi:BPMNShape id="Task_TypeTextRequest_di" bpmnElement="Task_TypeTextRequest">
        <dc:Bounds x="530" y="250" width="100" height="80" />
      </bpmndi:BPMNShape>
      <bpmndi:BPMNEdge id="Flow_1_di" bpmnElement="Flow_1">
        <di:waypoint x="236" y="208" />
        <di:waypoint x="280" y="208" />
      </bpmndi:BPMNEdge>
      <bpmndi:BPMNEdge id="Flow_2_di" bpmnElement="Flow_2">
        <di:waypoint x="380" y="208" />
        <di:waypoint x="425" y="208" />
      </bpmndi:BPMNEdge>
      <bpmndi:BPMNEdge id="Flow_3_di" bpmnElement="Flow_3">
        <di:waypoint x="450" y="183" />
        <di:waypoint x="450" y="140" />
        <di:waypoint x="530" y="140" />
      </bpmndi:BPMNEdge>
      <bpmndi:BPMNEdge id="Flow_4_di" bpmnElement="Flow_4">
        <di:waypoint x="450" y="233" />
        <di:waypoint x="450" y="290" />
        <di:waypoint x="530" y="290" />
        <bpmndi:BPMNLabel>
          <dc:Bounds x="425" y="253" width="80" height="14" />
        </bpmndi:BPMNLabel>
      </bpmndi:BPMNEdge>
      <bpmndi:BPMNEdge id="Flow_5_di" bpmnElement="Flow_5">
        <di:waypoint x="630" y="140" />
        <di:waypoint x="700" y="140" />
        <di:waypoint x="700" y="183" />
      </bpmndi:BPMNEdge>
      <bpmndi:BPMNEdge id="Flow_6_di" bpmnElement="Flow_6">
        <di:waypoint x="630" y="290" />
        <di:waypoint x="700" y="290" />
        <di:waypoint x="700" y="233" />
      </bpmndi:BPMNEdge>
      <bpmndi:BPMNEdge id="Flow_7_di" bpmnElement="Flow_7">
        <di:waypoint x="725" y="208" />
        <di:waypoint x="750" y="208" />
        <di:waypoint x="750" y="700" />
      </bpmndi:BPMNEdge>
      <bpmndi:BPMNEdge id="Flow_8_di" bpmnElement="Flow_8">
        <di:waypoint x="800" y="740" />
        <di:waypoint x="825" y="740" />
      </bpmndi:BPMNEdge>
      <bpmndi:BPMNEdge id="Flow_9_di" bpmnElement="Flow_9">
        <di:waypoint x="925" y="740" />
        <di:waypoint x="955" y="740" />
      </bpmndi:BPMNEdge>
      <bpmndi:BPMNEdge id="Flow_10_di" bpmnElement="Flow_10">
        <di:waypoint x="980" y="765" />
        <di:waypoint x="980" y="820" />
        <di:waypoint x="1322" y="820" />
      </bpmndi:BPMNEdge>
      <bpmndi:BPMNEdge id="Flow_11_di" bpmnElement="Flow_11">
        <di:waypoint x="980" y="715" />
        <di:waypoint x="980" y="680" />
        <di:waypoint x="1062" y="680" />
      </bpmndi:BPMNEdge>
      <bpmndi:BPMNEdge id="Flow_12_di" bpmnElement="Flow_12">
        <di:waypoint x="1358" y="820" />
        <di:waypoint x="1680" y="820" />
      </bpmndi:BPMNEdge>
      <bpmndi:BPMNEdge id="Flow_13_di" bpmnElement="Flow_13">
        <di:waypoint x="1098" y="680" />
        <di:waypoint x="1145" y="680" />
      </bpmndi:BPMNEdge>
      <bpmndi:BPMNEdge id="Flow_14_di" bpmnElement="Flow_14">
        <di:waypoint x="1255" y="680" />
        <di:waypoint x="1315" y="680" />
        <bpmndi:BPMNLabel>
          <dc:Bounds x="1178" y="583" width="84" height="14" />
        </bpmndi:BPMNLabel>
      </bpmndi:BPMNEdge>
      <bpmndi:BPMNEdge id="Flow_15_di" bpmnElement="Flow_15">
        <di:waypoint x="1340" y="705" />
        <di:waypoint x="1340" y="802" />
        <bpmndi:BPMNLabel>
          <dc:Bounds x="1316" y="743" width="48" height="14" />
        </bpmndi:BPMNLabel>
      </bpmndi:BPMNEdge>
      <bpmndi:BPMNEdge id="Flow_16_di" bpmnElement="Flow_16">
        <di:waypoint x="1365" y="680" />
        <di:waypoint x="1402" y="680" />
        <bpmndi:BPMNLabel>
          <dc:Bounds x="1298" y="638" width="84" height="14" />
        </bpmndi:BPMNLabel>
      </bpmndi:BPMNEdge>
      <bpmndi:BPMNEdge id="Flow_18_di" bpmnElement="Flow_18">
        <di:waypoint x="1420" y="662" />
        <di:waypoint x="1420" y="530" />
        <bpmndi:BPMNLabel>
          <dc:Bounds x="1337" y="576" width="65" height="27" />
        </bpmndi:BPMNLabel>
      </bpmndi:BPMNEdge>
      <bpmndi:BPMNEdge id="Flow_23_di" bpmnElement="Flow_23">
        <di:waypoint x="1730" y="780" />
        <di:waypoint x="1730" y="270" />
      </bpmndi:BPMNEdge>
      <bpmndi:BPMNEdge id="Flow_24_di" bpmnElement="Flow_24">
        <di:waypoint x="1780" y="230" />
        <di:waypoint x="1842" y="230" />
      </bpmndi:BPMNEdge>
      <bpmndi:BPMNEdge id="Flow_17_di" bpmnElement="Flow_17">
        <di:waypoint x="1480" y="490" />
        <di:waypoint x="1580" y="490" />
        <di:waypoint x="1580" y="800" />
        <di:waypoint x="1680" y="800" />
      </bpmndi:BPMNEdge>
    </bpmndi:BPMNPlane>
  </bpmndi:BPMNDiagram>
</bpmn:definitions>$bpmn$,
 'Tiếp nhận và xử lý yêu cầu dịch vụ phòng',
 'Khách gửi yêu cầu dịch vụ, nhân viên buồng phòng nhận việc (nhắc nhở và leo thang lễ tân theo SLA) và hoàn tất.',
 true, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP);

-- Authorization catalog and explicit access ownership. Catalog rows are production data, not fixtures.
CREATE TABLE authorization_permissions (
 code text PRIMARY KEY, domain_code text NOT NULL, name text NOT NULL, description text,
 staff_assignable boolean NOT NULL, is_active boolean NOT NULL DEFAULT true,
 created_at timestamptz NOT NULL, updated_at timestamptz NOT NULL
);
CREATE TABLE authorization_role_templates (
 code text PRIMARY KEY, name text NOT NULL, description text,
 is_active boolean NOT NULL DEFAULT true, created_at timestamptz NOT NULL, updated_at timestamptz NOT NULL
);
CREATE TABLE authorization_role_template_permissions (
 role_code text NOT NULL REFERENCES authorization_role_templates(code) ON DELETE RESTRICT,
 permission_code text NOT NULL REFERENCES authorization_permissions(code) ON DELETE RESTRICT,
 PRIMARY KEY(role_code, permission_code)
);
CREATE TABLE authorization_staff_access (
 staff_id text PRIMARY KEY, accommodation_id text NOT NULL,
 revision bigint NOT NULL DEFAULT 0 CHECK(revision >= 0),
 created_at timestamptz NOT NULL, updated_at timestamptz NOT NULL,
 UNIQUE(staff_id, accommodation_id),
 FOREIGN KEY(staff_id, accommodation_id) REFERENCES accommodation_staffs(id, accommodation_id) ON DELETE RESTRICT,
 FOREIGN KEY(accommodation_id) REFERENCES accommodations(id) ON DELETE RESTRICT
);
CREATE TABLE authorization_staff_roles (
 staff_id text NOT NULL, accommodation_id text NOT NULL,
 role_code text NOT NULL REFERENCES authorization_role_templates(code) ON DELETE RESTRICT,
 PRIMARY KEY(staff_id, role_code),
 FOREIGN KEY(staff_id, accommodation_id) REFERENCES authorization_staff_access(staff_id, accommodation_id) ON DELETE RESTRICT
);
CREATE TABLE authorization_staff_permissions (
 staff_id text NOT NULL, accommodation_id text NOT NULL,
 permission_code text NOT NULL REFERENCES authorization_permissions(code) ON DELETE RESTRICT,
 PRIMARY KEY(staff_id, permission_code),
 FOREIGN KEY(staff_id, accommodation_id) REFERENCES authorization_staff_access(staff_id, accommodation_id) ON DELETE RESTRICT
);
CREATE TABLE authorization_staff_delegations (
 staff_id text NOT NULL, accommodation_id text NOT NULL,
 permission_code text NOT NULL REFERENCES authorization_permissions(code) ON DELETE RESTRICT,
 PRIMARY KEY(staff_id, permission_code),
 FOREIGN KEY(staff_id, accommodation_id) REFERENCES authorization_staff_access(staff_id, accommodation_id) ON DELETE RESTRICT
);
CREATE TABLE authorization_changes (
 id text PRIMARY KEY, accommodation_id text NOT NULL, target_staff_id text NOT NULL,
 actor_type text NOT NULL, actor_id text NOT NULL, action text NOT NULL,
 before_state jsonb NOT NULL, after_state jsonb NOT NULL,
 revision bigint NOT NULL CHECK(revision > 0), occurred_at timestamptz NOT NULL,
 UNIQUE(target_staff_id, revision),
 FOREIGN KEY(target_staff_id, accommodation_id) REFERENCES authorization_staff_access(staff_id, accommodation_id) ON DELETE RESTRICT,
 CHECK(jsonb_typeof(before_state) = 'object' AND before_state ?& ARRAY['role_codes','permission_codes','delegatable_permission_codes']
   AND jsonb_typeof(before_state->'role_codes') = 'array' AND jsonb_typeof(before_state->'permission_codes') = 'array'
   AND jsonb_typeof(before_state->'delegatable_permission_codes') = 'array'),
 CHECK(jsonb_typeof(after_state) = 'object' AND after_state ?& ARRAY['role_codes','permission_codes','delegatable_permission_codes']
   AND jsonb_typeof(after_state->'role_codes') = 'array' AND jsonb_typeof(after_state->'permission_codes') = 'array'
   AND jsonb_typeof(after_state->'delegatable_permission_codes') = 'array')
);
CREATE INDEX authorization_changes_scope_cursor ON authorization_changes(accommodation_id, occurred_at DESC, id DESC);
CREATE INDEX authorization_changes_target_cursor ON authorization_changes(accommodation_id, target_staff_id, occurred_at DESC, id DESC);
CREATE FUNCTION reject_authorization_history_rewrite() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN RAISE EXCEPTION 'Authorization history is append-only'; END $$;
CREATE TRIGGER authorization_changes_append_only BEFORE UPDATE OR DELETE ON authorization_changes
 FOR EACH ROW EXECUTE FUNCTION reject_authorization_history_rewrite();

INSERT INTO authorization_permissions(code, domain_code, name, staff_assignable, created_at, updated_at) VALUES
 ('property.accommodation.create', 'property', 'Create accommodation', false, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP),
 ('property.accommodation.read', 'property', 'View accommodation', true, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP),
 ('property.accommodation.update', 'property', 'Update accommodation', true, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP),
 ('property.accommodation.suspend', 'property', 'Suspend accommodation', false, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP),
 ('property.accommodation.resume', 'property', 'Resume accommodation', false, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP),
 ('property.floor.create', 'property', 'Create floor', true, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP),
 ('property.floor.read', 'property', 'View floor', true, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP),
 ('property.floor.update', 'property', 'Update floor', true, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP),
 ('property.floor.delete', 'property', 'Delete floor', true, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP),
 ('property.room_type.create', 'property', 'Create room type', true, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP),
 ('property.room_type.read', 'property', 'View room type', true, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP),
 ('property.room_type.update', 'property', 'Update room type', true, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP),
 ('property.room_type.delete', 'property', 'Delete room type', true, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP),
 ('property.room_status.create', 'property', 'Create room status', true, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP),
 ('property.room_status.read', 'property', 'View room status', true, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP),
 ('property.room_status.update', 'property', 'Update room status', true, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP),
 ('property.room_status.delete', 'property', 'Delete room status', true, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP),
 ('property.room.create', 'property', 'Create room', true, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP),
 ('property.room.read', 'property', 'View room', true, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP),
 ('property.room.update', 'property', 'Update room', true, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP),
 ('property.room.delete', 'property', 'Delete room', true, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP),
 ('authorization.permission.read', 'authorization', 'View permission catalog and role templates', true, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP),
 ('authorization.staff_access.read', 'authorization', 'View staff access', true, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP),
 ('authorization.staff_access.update', 'authorization', 'Adjust staff access', true, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP),
 ('authorization.change.read', 'authorization', 'View permission adjustment history', true, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP),
 ('authorization.delegation.update', 'authorization', 'Set permission delegation scope', false, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP);
INSERT INTO authorization_permissions
    (code, domain_code, name, description, staff_assignable, is_active, created_at, updated_at)
VALUES
    ('reservation.reservation.read', 'reservation', 'View reservation details', NULL, true, true, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP),
    ('reservation.reservation.update', 'reservation', 'Update reservation expiry', NULL, true, true, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP),
    ('reservation.qr.generate', 'reservation', 'Generate guest reservation QR', NULL, true, true, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP);
INSERT INTO authorization_permissions(code, domain_code, name, staff_assignable, created_at, updated_at) VALUES
 ('staff.account.read', 'staff', 'View staff accounts', true, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP),
 ('staff.account.create', 'staff', 'Create staff account', true, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP),
 ('staff.account.update', 'staff', 'Activate or suspend staff account', true, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP),
 ('staff.activity.read', 'staff', 'View staff activity', true, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP);
INSERT INTO authorization_role_templates(code, name, created_at, updated_at) VALUES
 ('manager', 'Manager', CURRENT_TIMESTAMP, CURRENT_TIMESTAMP),
 ('receptionist', 'Receptionist', CURRENT_TIMESTAMP, CURRENT_TIMESTAMP),
 ('housekeeper', 'Housekeeper', CURRENT_TIMESTAMP, CURRENT_TIMESTAMP);
INSERT INTO authorization_role_template_permissions(role_code, permission_code)
 SELECT 'manager', code FROM authorization_permissions WHERE staff_assignable;
INSERT INTO authorization_role_template_permissions(role_code, permission_code)
 SELECT 'receptionist', code FROM authorization_permissions
 WHERE code IN ('property.floor.read','property.room_type.read','property.room_status.read','property.room.read',
               'reservation.reservation.read','reservation.reservation.update','reservation.qr.generate','staff.account.read');

-- Compatibility arrays remain empty by default; runtime authority is held by explicit Authorization memberships.
COMMENT ON COLUMN accommodation_staffs.role_codes IS 'Legacy storage; runtime authority is authorization_staff_roles';
COMMENT ON COLUMN accommodation_staffs.permission_codes IS 'Legacy storage; runtime authority is authorization_staff_permissions';
-- A fresh baseline contains no staff access, delegations or invented authorization history.

-- Task deadlines and Communication transport data are local to the monolith, not a domain broker.
CREATE INDEX requests_unclaimed_deadlines ON requests(created_at, id) WHERE owner_staff_id IS NULL AND status = 'broadcasted';
CREATE INDEX voice_sessions_reconcile ON voice_sessions(last_seen_at, id) WHERE removed_at IS NULL;
CREATE TABLE notification_push_devices (
 id text PRIMARY KEY, accommodation_id text NOT NULL, staff_id text NOT NULL,
 device_id text NOT NULL, token text NOT NULL UNIQUE, is_active boolean NOT NULL DEFAULT true,
 created_at timestamptz NOT NULL, updated_at timestamptz NOT NULL,
 -- Push text language chosen by the device (vi, en or ko); appended last so positional inserts keep working.
 language text NOT NULL DEFAULT 'vi' CONSTRAINT notification_push_devices_language_check CHECK (language IN ('vi', 'en', 'ko')),
 UNIQUE(staff_id, device_id),
 FOREIGN KEY(staff_id, accommodation_id) REFERENCES accommodation_staffs(id, accommodation_id) ON DELETE RESTRICT
);
CREATE TABLE notifications (
 id text PRIMARY KEY, accommodation_id text NOT NULL, request_id text,
 staff_id text NOT NULL, event_id text NOT NULL, kind text NOT NULL, title text NOT NULL, body text NOT NULL,
 push_status text NOT NULL DEFAULT 'PENDING', expires_at timestamptz NOT NULL,
 next_attempt_at timestamptz NOT NULL, created_at timestamptz NOT NULL,
 read_at timestamptz, channel_id text, message_id text REFERENCES communication_messages(id),
 process_id text,
 -- Flat interpolation values for client and push localization; NULL for rows written before params existed.
 params jsonb CONSTRAINT notifications_params_check CHECK (params IS NULL OR jsonb_typeof(params) = 'object'),
 UNIQUE(event_id, staff_id),
 FOREIGN KEY(request_id, accommodation_id) REFERENCES requests(id, accommodation_id) ON DELETE RESTRICT,
 FOREIGN KEY(staff_id, accommodation_id) REFERENCES accommodation_staffs(id, accommodation_id) ON DELETE RESTRICT,
 CONSTRAINT notifications_channel_scope_fk FOREIGN KEY(channel_id, accommodation_id)
    REFERENCES communication_channels(id, accommodation_id) ON DELETE RESTRICT,
 CONSTRAINT notifications_push_status_check CHECK (push_status IN ('PENDING', 'DONE', 'CANCELLED', 'NOT_REQUESTED')),
 CONSTRAINT notifications_legacy_no_push_check
    CHECK (kind <> 'LEGACY_TASK_BROADCAST' OR (push_status = 'NOT_REQUESTED' AND read_at IS NULL)),
 CONSTRAINT notifications_source_check CHECK (
    (kind = 'CHANNEL_MESSAGE' AND request_id IS NULL AND channel_id IS NOT NULL AND message_id IS NOT NULL AND process_id IS NULL)
    OR (kind = 'PROCESS_BOTTLENECK' AND request_id IS NULL AND channel_id IS NULL AND message_id IS NULL AND process_id IS NOT NULL)
    OR (kind NOT IN ('CHANNEL_MESSAGE', 'PROCESS_BOTTLENECK') AND request_id IS NOT NULL AND channel_id IS NULL AND message_id IS NULL AND process_id IS NULL)
 )
);
CREATE INDEX notifications_push_due ON notifications(next_attempt_at, id) WHERE push_status = 'PENDING';
CREATE INDEX notifications_inbox ON notifications(staff_id, accommodation_id, created_at DESC, id DESC)
    WHERE kind <> 'LEGACY_TASK_BROADCAST';
CREATE INDEX notifications_unread ON notifications(staff_id, accommodation_id, created_at DESC, id DESC)
    WHERE read_at IS NULL AND kind <> 'LEGACY_TASK_BROADCAST';
CREATE INDEX notifications_channel_id ON notifications(channel_id) WHERE channel_id IS NOT NULL;
CREATE INDEX notifications_message_id ON notifications(message_id) WHERE message_id IS NOT NULL;
CREATE TABLE notification_push_deliveries (
 id text PRIMARY KEY, notification_id text NOT NULL REFERENCES notifications(id) ON DELETE RESTRICT,
 device_id text NOT NULL REFERENCES notification_push_devices(id) ON DELETE RESTRICT,
 status text NOT NULL DEFAULT 'PENDING', attempts integer NOT NULL DEFAULT 0,
 provider_message_id text, error_code text, updated_at timestamptz NOT NULL,
 UNIQUE(notification_id, device_id), CHECK(attempts >= 0)
);

-- An Owner is not accommodation staff, so their inbox mirrors the staff tables keyed by accommodation_owner.
CREATE TABLE owner_notification_push_devices (
 id text PRIMARY KEY, accommodation_id text NOT NULL REFERENCES accommodations(id) ON DELETE RESTRICT,
 owner_id text NOT NULL REFERENCES accommodation_owner(id) ON DELETE RESTRICT,
 device_id text NOT NULL, token text NOT NULL, is_active boolean NOT NULL DEFAULT true,
 created_at timestamptz NOT NULL, updated_at timestamptz NOT NULL,
 language text NOT NULL DEFAULT 'vi' CONSTRAINT owner_notification_push_devices_language_check CHECK (language IN ('vi', 'en', 'ko')),
 -- One Owner device follows every accommodation it opens, so a token repeats across accommodations.
 UNIQUE(token, accommodation_id), UNIQUE(owner_id, accommodation_id, device_id)
);
CREATE TABLE owner_notifications (
 id text PRIMARY KEY, accommodation_id text NOT NULL REFERENCES accommodations(id) ON DELETE RESTRICT,
 owner_id text NOT NULL REFERENCES accommodation_owner(id) ON DELETE RESTRICT,
 event_id text NOT NULL, kind text NOT NULL, title text NOT NULL, body text NOT NULL,
 push_status text NOT NULL DEFAULT 'PENDING', expires_at timestamptz NOT NULL,
 next_attempt_at timestamptz NOT NULL, created_at timestamptz NOT NULL,
 read_at timestamptz, process_id text NOT NULL,
 params jsonb CONSTRAINT owner_notifications_params_check CHECK (params IS NULL OR jsonb_typeof(params) = 'object'),
 UNIQUE(event_id, owner_id),
 CONSTRAINT owner_notifications_push_status_check CHECK (push_status IN ('PENDING', 'DONE', 'CANCELLED', 'NOT_REQUESTED')),
 CONSTRAINT owner_notifications_kind_check CHECK (kind = 'PROCESS_BOTTLENECK')
);
CREATE INDEX owner_notifications_push_due ON owner_notifications(next_attempt_at, id) WHERE push_status = 'PENDING';
CREATE INDEX owner_notifications_inbox ON owner_notifications(owner_id, accommodation_id, created_at DESC, id DESC);
CREATE INDEX owner_notifications_unread ON owner_notifications(owner_id, accommodation_id, created_at DESC, id DESC)
    WHERE read_at IS NULL;
CREATE TABLE owner_notification_push_deliveries (
 id text PRIMARY KEY, notification_id text NOT NULL REFERENCES owner_notifications(id) ON DELETE RESTRICT,
 device_id text NOT NULL REFERENCES owner_notification_push_devices(id) ON DELETE RESTRICT,
 status text NOT NULL DEFAULT 'PENDING', attempts integer NOT NULL DEFAULT 0,
 provider_message_id text, error_code text, updated_at timestamptz NOT NULL,
 UNIQUE(notification_id, device_id), CHECK(attempts >= 0)
);

-- Persistent opt-in channel membership, independent of transient voice/SSE presence.
CREATE TABLE communication_channel_memberships (
    accommodation_id text NOT NULL,
    channel_id text NOT NULL,
    staff_id text NOT NULL,
    joined_at timestamptz NOT NULL,
    left_at timestamptz,
    PRIMARY KEY (channel_id, staff_id),
    FOREIGN KEY (channel_id, accommodation_id) REFERENCES communication_channels(id, accommodation_id) ON DELETE CASCADE,
    FOREIGN KEY (staff_id, accommodation_id) REFERENCES accommodation_staffs(id, accommodation_id) ON DELETE RESTRICT,
    CHECK (left_at IS NULL OR left_at >= joined_at)
);
CREATE INDEX communication_channel_memberships_active ON communication_channel_memberships(accommodation_id,channel_id,staff_id) WHERE left_at IS NULL;

INSERT INTO authorization_permissions(code, domain_code, name, description, staff_assignable, created_at, updated_at)
 SELECT code, split_part(code,'.',1), name, description, true, now(), now() FROM (VALUES
 ('task.task.read','Read task feed','Read tasks in the current accommodation'),
 ('task.task.create','Create staff task','Create an internal task'),
 ('task.task.claim','Claim task','Claim matching unassigned tasks before escalation'),
 ('task.task.assign','Assign task','Receptionist assigns an escalated task'),
 ('task.task.complete','Complete task','Complete owned tasks with uploaded evidence'),
 ('task.evidence.read','Review task evidence','Read task evidence'),
 ('communication.channel.manage','Manage communication channels','Create edit and archive internal channels'),
 ('communication.channel.read','Read communication channels','Read internal channels'),
 ('communication.message.send','Send messages','Send messages in authorized channels'),
 ('communication.message.edit','Edit own messages','Edit own message text in writable channels'),
 ('communication.voice.use','Use channel voice','Open close join and leave internal channel voice')) AS p(code,name,description);
INSERT INTO authorization_role_template_permissions(role_code, permission_code)
 SELECT r.code, p.code FROM authorization_role_templates r CROSS JOIN authorization_permissions p
 WHERE (r.code='manager' AND p.code IN ('task.task.read','task.evidence.read','communication.channel.manage','communication.channel.read','communication.message.send','communication.message.edit','communication.voice.use'))
 OR (r.code='receptionist' AND (p.code LIKE 'task.%' OR p.code IN ('communication.channel.read','communication.message.send','communication.message.edit','communication.voice.use')))
 OR (r.code='housekeeper' AND p.code IN ('task.task.read','task.task.claim','task.task.complete','communication.channel.read','communication.message.send','communication.message.edit','communication.voice.use'));

-- Configuration reference catalog only; existing staff memberships are never backfilled.
INSERT INTO authorization_permissions(code, domain_code, name, description, staff_assignable, created_at, updated_at)
 SELECT 'configuration.' || resource || '.' || action, 'configuration',
        initcap(action) || ' ' || replace(resource, '_', ' '), 'Manage accommodation configuration', true, now(), now()
 FROM (VALUES ('business_policy'), ('system_flag')) resources(resource)
 CROSS JOIN (VALUES ('create'), ('read'), ('update'), ('delete')) actions(action);
INSERT INTO authorization_role_template_permissions(role_code, permission_code)
 SELECT 'manager', code FROM authorization_permissions WHERE domain_code='configuration';
CREATE INDEX idx_requests_deadline_scan ON requests(accommodation_id,id)
 WHERE owner_staff_id IS NULL AND status = 'broadcasted';

ALTER TABLE reservations ADD CONSTRAINT reservations_room_accommodation_fk
    FOREIGN KEY (room_id, accommodation_id) REFERENCES rooms (id, accommodation_id) ON DELETE RESTRICT;

-- Property-owned PMS integration profiles. No snapshots or audit table.
CREATE TABLE pms_profiles (
    id text PRIMARY KEY,
    version integer NOT NULL CHECK (version > 0),
    definition jsonb NOT NULL CHECK (jsonb_typeof(definition) = 'object' AND definition->>'id' = id),
    is_active boolean NOT NULL DEFAULT true,
    created_at timestamptz NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at timestamptz NOT NULL DEFAULT CURRENT_TIMESTAMP
);
INSERT INTO pms_profiles(id, version, definition) VALUES ('KiotViet', 4, '{"id": "KiotViet", "displayName": "KiotViet Hotel", "description": "Phần mềm quản lý khách sạn KiotViet (hotel.kiotviet.vn)", "loginUrl": "https://hotel.kiotviet.vn/login", "loginState": "LOGIN", "cursor_wait_time": 1500, "uiGraph": {"initial": "LOGIN", "detectOrder": ["POS_BOOKING", "LOGIN", "POS_HOME", "MENU_THIET_LAP", "QUAN_LY_HANG_PHONG", "QUAN_LY_PHONG", "THONG_TIN_KHACH_SAN", "DASHBOARD"], "states": {"LOGIN": {"title": "Đăng nhập", "detect": ["#Retailer", "#retailerInp"], "on": {"AUTH_SUCCESS": "DASHBOARD"}}, "POS_HOME": {"title": "Màn hình Lễ tân (POS)", "detect": ["div.reception-item##0"], "on": {"a[href$=\"/#/Invoices\"], a[href$=\"/p/invoices\"]": "DASHBOARD"}}, "MENU_THIET_LAP": {"title": "Menu Thiết lập", "detect": ["kv-dropdown-menu-setting a[href$=\"/p/settings/retailer\"]"], "on": {"kv-dropdown-menu-setting a[href$=\"/p/settings/retailer\"]": "THONG_TIN_KHACH_SAN"}}, "QUAN_LY_HANG_PHONG": {"title": "Quản lý hạng phòng", "detect": ["table.k-grid-table td.bk-cell-quantity"], "on": {"kv-navigation ul.bk-nav-pills li:nth-child(2) a": "QUAN_LY_PHONG", "i.ik-gear": "MENU_THIET_LAP"}}, "QUAN_LY_PHONG": {"title": "Quản lý phòng", "detect": ["table.k-grid-table td.bk-cell-area"], "on": {"kv-navigation ul.bk-nav-pills li:nth-child(1) a": "QUAN_LY_HANG_PHONG", "i.ik-gear": "MENU_THIET_LAP"}}, "THONG_TIN_KHACH_SAN": {"title": "Thông tin khách sạn", "detect": ["kv-form-field input.k-input-inner"], "on": {"kv-menu a[href$=\"/p/room-classes-rooms\"]": "QUAN_LY_HANG_PHONG", "i.ik-gear": "MENU_THIET_LAP"}}, "DASHBOARD": {"title": "Trang tổng quan", "detect": ["kv-menu.bk-header-nav"], "on": {"a.bk-btn-outline-primary[href*=\"/pos/\"]": "POS_HOME", "kv-menu a[href$=\"/p/room-classes-rooms\"]": "QUAN_LY_HANG_PHONG", "i.ik-gear": "MENU_THIET_LAP"}}, "POS_BOOKING": {"title": "Chi tiết đặt phòng", "detect": ["kv-cart-sale-item.active##0"], "on": {"button.header-btn::text=Lịch đặt phòng": "POS_HOME"}}}}, "screens": {"hotelInfo": {"state": "THONG_TIN_KHACH_SAN", "fields": {"name": "kv-form-field input.k-input-inner##1", "hotline": "kv-form-field input.k-input-inner##2", "address": "kv-form-field input.k-input-inner##4"}}, "roomTypes": {"state": "QUAN_LY_HANG_PHONG", "rows": "table.k-grid-table tbody tr.k-master-row:not(.k-detail-row *)", "fields": {"code": "td.bk-cell-code", "name": "td.bk-cell-name-auto", "price": "@col=Giá ngày đêm", "firstHourPrice": "@col=Giá giờ", "overnightPrice": "@col=Giá qua đêm", "dayUsePrice": "@col=Giá theo buổi"}, "pagination": {"next": "button.bk-pagination-btn:has(i.ik-angle-right)"}, "detail": {"open": ["td.bk-cell-name-auto", "tr.k-detail-row button.bk-btn-primary"], "root": "[role=\"dialog\"]", "fields": {"earlyCheckinHourPrice": ".bk-collapse-content kv-input-number input##0", "lateCheckoutHourPrice": ".bk-collapse-content kv-input-number input##1", "standardAdult": "kv-input-number[formcontrolname=\"standardAdult\"] input", "standardChildren": "kv-input-number[formcontrolname=\"standardChildren\"] input", "maxAdult": "kv-input-number[formcontrolname=\"maxAdult\"] input", "maxChildren": "kv-input-number[formcontrolname=\"maxChildren\"] input", "extraAdultPrice": "kv-input-number.bk-width-220 input##0", "extraChildPrice": "kv-input-number.bk-width-220 input##1"}, "close": "[role=\"dialog\"] button::text=Bỏ qua"}}, "rooms": {"state": "QUAN_LY_PHONG", "rows": "table.k-grid-table tbody tr", "fields": {"name": "td.bk-cell-name-short-auto", "type": "td.bk-cell-name-auto", "status": "td.bk-cell-status", "floor": "td.bk-cell-area"}, "pagination": {"next": "button.bk-pagination-btn:has(i.ik-angle-right)"}}}, "transform": {"hotelTypeDefault": "hotel", "roomStatus": {"Đang kinh doanh": "ready", "Ngừng kinh doanh": "deactivated"}}, "realtime": {"state": "POS_HOME", "rows": "div.reception-item", "fields": {"name": "h1.reception-room-name", "housekeeping": ".reception-item-header", "guest": ".reception-customer h4"}, "occupiedClasses": ["reception-item-checked-in", "reception-item-departure", "reception-item-over-checked-out"], "pendingClasses": ["reception-item-incoming-in-hours"], "housekeepingMap": {"Sạch": "ready", "Chưa dọn": "preparing"}, "counters": {"empty": "button.status-filter-btn.btn-empty"}, "watch": "kv-reception-map-view", "refresh": "button[title=\"Đồng bộ dữ liệu đặt phòng\"]", "debounceMs": 500, "rescanIntervalMs": 60000, "hiddenReloadMs": 30000, "stay": {"roomOpen": "h1.reception-room-name::text={roomName}", "bookingFields": {"bookingId": "kv-app-appointment-detail-popup .ht-col-6 .ht-font-medium span", "roomName": "kv-app-appointment-detail-popup h3.ht-modal-title~~^Chi tiết (.+)$"}, "detailsOpen": "kv-app-appointment-detail-popup button::text=Sửa đặt phòng", "fields": {"roomStayId": "kv-cart-sale-item.active@@id", "roomName": "kv-cart-sale-item.active .cart-head-title h2~~^(.*) - ", "accountId": "a[href*=''/mhqlv2/'']@@href~~/mhqlv2/([^/]+)/"}, "close": "button.header-btn::text=Lịch đặt phòng"}}}'::jsonb);
INSERT INTO pms_profiles(id, version, definition) VALUES ('KhachSanSo', 1, '{"id": "KhachSanSo", "displayName": "Khachsanso.vn PMS", "description": "Phần mềm quản lý khách sạn Khachsanso.vn (mỗi khách sạn có tên miền riêng <ten-khach-san>.khachsanso.vn)", "loginUrl": "https://app.khachsanso.vn/login", "loginHostSuffix": "khachsanso.vn", "loginState": "LOGIN", "cursor_wait_time": 1500, "uiGraph": {"initial": "LOGIN", "detectOrder": ["LOGIN", "SO_DO_PHONG", "HANG_PHONG", "PHONG", "CAU_HINH_KS", "MENU_CAU_HINH", "DASHBOARD"], "states": {"LOGIN": {"title": "Đăng nhập", "detect": ["input[name=\"password\"]"], "on": {"AUTH_SUCCESS": "DASHBOARD"}}, "SO_DO_PHONG": {"title": "Sơ đồ phòng", "detect": ["h1::text=Sơ đồ phòng"], "on": {"a[href=\"/pms/room-types\"]": "HANG_PHONG", "a[href=\"/pms/settings\"]": "CAU_HINH_KS", "a[href=\"/pms\"]": "DASHBOARD"}}, "HANG_PHONG": {"title": "Cấu hình › Hạng phòng", "detect": ["h1::text=Hạng phòng"], "on": {"button::text=Cấu hình": "MENU_CAU_HINH", "a[href=\"/pms/settings\"]": "CAU_HINH_KS", "a[href=\"/pms/floor-plan\"]": "SO_DO_PHONG"}}, "PHONG": {"title": "Cấu hình › Phòng", "detect": ["h1::text=Phòng"], "on": {"a[href=\"/pms/room-types\"]": "HANG_PHONG", "a[href=\"/pms/settings\"]": "CAU_HINH_KS", "a[href=\"/pms/floor-plan\"]": "SO_DO_PHONG"}}, "CAU_HINH_KS": {"title": "Cấu hình › Cài đặt khách sạn", "detect": ["h1::text=Cấu hình khách sạn"], "on": {"a[href=\"/pms/room-types\"]": "HANG_PHONG", "button::text=Cấu hình": "MENU_CAU_HINH", "a[href=\"/pms/floor-plan\"]": "SO_DO_PHONG"}}, "MENU_CAU_HINH": {"title": "Cột trái › nhóm Cấu hình đang mở", "detect": ["a[href=\"/pms/rooms\"]"], "on": {"a[href=\"/pms/rooms\"]": "PHONG", "a[href=\"/pms/room-types\"]": "HANG_PHONG", "a[href=\"/pms/settings\"]": "CAU_HINH_KS"}}, "DASHBOARD": {"title": "Tổng quan", "detect": ["a[href=\"/pms/floor-plan\"]"], "on": {"a[href=\"/pms/floor-plan\"]": "SO_DO_PHONG", "a[href=\"/pms/room-types\"]": "HANG_PHONG", "a[href=\"/pms/settings\"]": "CAU_HINH_KS"}}}}, "screens": {"hotelInfo": {"state": "CAU_HINH_KS", "fields": {"name": "main input[type=\"text\"]##0", "hotline": "main input[type=\"text\"]##2", "email": "main input[type=\"email\"]", "address": "main textarea"}}, "roomTypes": {"state": "HANG_PHONG", "rows": "main div.rounded-xl.group", "fields": {"code": "span.font-mono", "name": "h3", "price": "strong", "firstHourPrice": "div.items-baseline > span:last-child##0", "additionalHourPrice": "div.items-baseline > span:last-child##1", "overnightPrice": "div.items-baseline > span:last-child##2", "standardAdult": "div.text-slate-500 > span:first-child~~^(\\d+)", "maxAdult": "div.text-slate-500 > span:first-child~~-(\\d+)"}}, "rooms": {"state": "PHONG", "rows": "main div.divide-y > div.group", "fields": {"name": "span.font-mono.text-base", "code": "span.font-mono.text-base", "type": "span.text-xs > span.font-mono", "status": "span.rounded-full"}, "detail": {"open": ["button:has(svg.lucide-pencil)"], "root": "aside[role=\"dialog\"]", "fields": {"floor": "input[type=\"number\"]"}, "close": "button::text=Huỷ"}}}, "transform": {"hotelTypeDefault": "hotel", "roomStatus": {"Sạch": "ready", "Đã kiểm tra": "ready", "Cần dọn": "preparing", "Đang dọn": "preparing", "Bảo trì": "preparing"}}, "realtime": {"state": "SO_DO_PHONG", "rows": "main section div.grid > div.group", "fields": {"name": "div[title^=\"Phòng\"]@@title~~^Phòng (.+?) - ", "housekeeping": "span.font-bold.flex-shrink-0"}, "occupiedClasses": ["border-emerald-500", "border-emerald-400", "border-rose-500"], "pendingClasses": ["border-blue-400", "border-orange-400"], "housekeepingMap": {"Trống sạch": "ready", "Cần dọn": "preparing", "Bảo trì": "deactivated"}, "watch": "main", "debounceMs": 500, "rescanIntervalMs": 60000}}'::jsonb);

-- PMS workflows have dedicated permissions; manual catalog permissions remain unchanged.
INSERT INTO authorization_permissions(code, domain_code, name, staff_assignable, created_at, updated_at)
VALUES ('property.pms_sync.onboard', 'property', 'Onboard PMS catalog', true, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP),
       ('property.pms_sync.realtime', 'property', 'Synchronize PMS room statuses', true, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP)
ON CONFLICT (code) DO NOTHING;

INSERT INTO authorization_role_template_permissions(role_code, permission_code)
SELECT r.code, p.code FROM authorization_role_templates r CROSS JOIN authorization_permissions p
WHERE r.code IN ('receptionist', 'manager')
  AND p.code IN ('property.pms_sync.onboard', 'property.pms_sync.realtime')
ON CONFLICT DO NOTHING;


-- The BPMN process map shows bottlenecks and live work of the whole accommodation, so it is not part
-- of the read catalog every role receives: the Owner sees it, and the manager through the grant below.
INSERT INTO authorization_permissions(code, domain_code, name, staff_assignable, created_at, updated_at)
VALUES ('analytic.process.monitor', 'analytic', 'Monitor the process map', true, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP)
ON CONFLICT (code) DO NOTHING;


-- Grant the current read catalog to every role; preserve all mutation grants.
INSERT INTO authorization_role_template_permissions(role_code, permission_code)
SELECT r.code, p.code FROM authorization_role_templates r CROSS JOIN authorization_permissions p
WHERE p.is_active AND p.staff_assignable AND p.code LIKE '%.read'
ON CONFLICT DO NOTHING;

-- A manager runs the accommodation for the Owner: the template holds every permission staff can hold.
-- Must stay the last catalog statement so permissions added above are included.
INSERT INTO authorization_role_template_permissions(role_code, permission_code)
SELECT 'manager', p.code FROM authorization_permissions p
WHERE p.is_active AND p.staff_assignable
ON CONFLICT DO NOTHING;


-- Provider identities are observed by the UI patrol; do not guess a backfill from room names.
CREATE TABLE reservation_pms_stays (
    id text PRIMARY KEY,
    accommodation_id text NOT NULL REFERENCES accommodations(id),
    pms_source text NOT NULL CHECK (btrim(pms_source) <> ''),
    pms_account_id text NOT NULL CHECK (btrim(pms_account_id) <> ''),
    pms_booking_id text NOT NULL CHECK (btrim(pms_booking_id) <> ''),
    pms_room_stay_id text NOT NULL CHECK (btrim(pms_room_stay_id) <> ''),
    room_id text NOT NULL,
    reservation_id text REFERENCES reservations(id) ON DELETE RESTRICT,
    cleaning_task_id text REFERENCES requests(id) ON DELETE RESTRICT,
    created_at timestamptz NOT NULL,
    updated_at timestamptz NOT NULL,
    CONSTRAINT reservation_pms_stays_room_scope_fk FOREIGN KEY (room_id, accommodation_id) REFERENCES rooms(id, accommodation_id),
    CONSTRAINT reservation_pms_stays_identity_uq UNIQUE (accommodation_id, pms_source, pms_account_id, pms_room_stay_id, room_id)
);
CREATE INDEX reservation_pms_stays_room_observation_idx ON reservation_pms_stays(accommodation_id, room_id, updated_at DESC, id DESC);
CREATE INDEX reservation_pms_stays_reservation_idx ON reservation_pms_stays(reservation_id) WHERE reservation_id IS NOT NULL;

-- Agency customer ownership and hotel Support.
CREATE TABLE agency_accounts (
    id text PRIMARY KEY,
    name text NOT NULL,
    email text NOT NULL,
    password_hash text NOT NULL,
    phone text,
    is_active boolean NOT NULL DEFAULT true,
    created_at timestamptz NOT NULL,
    updated_at timestamptz NOT NULL
);
CREATE UNIQUE INDEX agency_accounts_email_unique ON agency_accounts (lower(trim(email)));
ALTER TABLE accommodations ADD COLUMN agency_id text REFERENCES agency_accounts(id);
CREATE INDEX accommodations_agency_idx ON accommodations(agency_id);

-- A ticket is raised either by a hotel (Owner/Staff) or by an Agency to Admin, never both.
CREATE TABLE support_tickets (
    id text PRIMARY KEY,
    code text NOT NULL UNIQUE,
    accommodation_id text REFERENCES accommodations(id),
    sender_type text NOT NULL CHECK (sender_type IN ('OWNER', 'STAFF', 'AGENCY')),
    sender_id text NOT NULL,
    category text NOT NULL CHECK (category IN ('BUG', 'TECHNICAL', 'USAGE', 'FEEDBACK', 'OTHER', 'SUGGESTION', 'SUPPORT')),
    content text NOT NULL CHECK (length(trim(content)) > 0),
    status text NOT NULL CHECK (status IN ('OPEN', 'ACCEPTED', 'COMPLETED')),
    handling_party text NOT NULL CHECK (handling_party IN ('AGENCY', 'ADMIN')),
    created_at timestamptz NOT NULL,
    updated_at timestamptz NOT NULL,
    agency_id text REFERENCES agency_accounts(id),
    CONSTRAINT support_tickets_scope_check CHECK (
        (sender_type IN ('OWNER', 'STAFF') AND accommodation_id IS NOT NULL AND agency_id IS NULL
            AND category IN ('BUG', 'TECHNICAL', 'USAGE', 'FEEDBACK', 'OTHER'))
        OR (sender_type = 'AGENCY' AND accommodation_id IS NULL AND agency_id = sender_id AND handling_party = 'ADMIN'
            AND category IN ('BUG', 'FEEDBACK', 'SUGGESTION', 'SUPPORT'))
    )
);
CREATE INDEX support_tickets_accommodation_idx ON support_tickets(accommodation_id, created_at DESC, id);
CREATE INDEX support_tickets_agency_idx ON support_tickets(agency_id, created_at DESC, id) WHERE agency_id IS NOT NULL;
CREATE TABLE support_ticket_messages (
    id text PRIMARY KEY,
    ticket_id text NOT NULL REFERENCES support_tickets(id),
    sender_type text NOT NULL CHECK (sender_type IN ('OWNER', 'STAFF', 'AGENCY', 'ADMIN')),
    sender_id text NOT NULL,
    content text NOT NULL CHECK (length(trim(content)) > 0),
    created_at timestamptz NOT NULL
);
CREATE INDEX support_ticket_messages_ticket_idx ON support_ticket_messages(ticket_id, created_at, id);

-- Support attachments: private blobs with ticket-scoped metadata.
ALTER TABLE support_ticket_messages ADD CONSTRAINT support_ticket_messages_id_ticket_unique UNIQUE (id, ticket_id);
CREATE TABLE support_attachments (
    id text PRIMARY KEY,
    ticket_id text NOT NULL REFERENCES support_tickets(id),
    message_id text,
    storage_key text NOT NULL UNIQUE,
    original_filename text NOT NULL CHECK (length(original_filename) BETWEEN 1 AND 255),
    content_type text NOT NULL CHECK (content_type IN ('image/png','image/jpeg','image/webp','application/pdf')),
    size_bytes bigint NOT NULL CHECK (size_bytes BETWEEN 1 AND 10485760),
    created_at timestamptz NOT NULL,
    CONSTRAINT support_attachments_message_ticket_fk FOREIGN KEY (message_id, ticket_id) REFERENCES support_ticket_messages(id, ticket_id)
);
CREATE INDEX support_attachments_ticket_message_idx ON support_attachments(ticket_id, message_id, created_at, id);

-- Public free-trial registrations from the website. No hotel exists yet; the first Agency to claim owns the follow-up.
CREATE TABLE support_trial_requests (
    id text PRIMARY KEY,
    code text NOT NULL UNIQUE,
    full_name text NOT NULL CHECK (length(trim(full_name)) BETWEEN 1 AND 120),
    phone text NOT NULL CHECK (length(trim(phone)) BETWEEN 1 AND 32),
    email text NOT NULL CHECK (length(trim(email)) BETWEEN 1 AND 254),
    need text NOT NULL CHECK (length(trim(need)) BETWEEN 1 AND 500),
    note text CHECK (note IS NULL OR length(note) <= 2000),
    status text NOT NULL CHECK (status IN ('OPEN', 'CLAIMED', 'COMPLETED', 'CANCELLED')),
    claimed_by_agency_id text REFERENCES agency_accounts(id),
    claimed_at timestamptz,
    created_at timestamptz NOT NULL,
    updated_at timestamptz NOT NULL,
    CONSTRAINT support_trial_requests_open_unclaimed CHECK (status <> 'OPEN' OR (claimed_by_agency_id IS NULL AND claimed_at IS NULL)),
    CONSTRAINT support_trial_requests_claimed_has_agency CHECK (status NOT IN ('CLAIMED', 'COMPLETED') OR (claimed_by_agency_id IS NOT NULL AND claimed_at IS NOT NULL))
);
CREATE INDEX support_trial_requests_status_idx ON support_trial_requests(status, created_at DESC, id);
CREATE INDEX support_trial_requests_agency_idx ON support_trial_requests(claimed_by_agency_id, created_at DESC, id);

-- Admin inbox owned by Notification: one row per Admin, console only (no push devices or deliveries).
CREATE TABLE admin_notifications (
 id text PRIMARY KEY,
 admin_id text NOT NULL REFERENCES admins(id) ON DELETE RESTRICT,
 event_id text NOT NULL, kind text NOT NULL, title text NOT NULL, body text NOT NULL,
 ticket_id text NOT NULL REFERENCES support_tickets(id) ON DELETE RESTRICT,
 params jsonb CONSTRAINT admin_notifications_params_check CHECK (params IS NULL OR jsonb_typeof(params) = 'object'),
 created_at timestamptz NOT NULL, read_at timestamptz,
 UNIQUE(event_id, admin_id),
 CONSTRAINT admin_notifications_kind_check CHECK (kind = 'SUPPORT_TICKET_OPENED')
);
CREATE INDEX admin_notifications_inbox ON admin_notifications(admin_id, created_at DESC, id DESC);
CREATE INDEX admin_notifications_unread ON admin_notifications(admin_id, created_at DESC, id DESC) WHERE read_at IS NULL;

-- Admin/Agency platform authorization: account access roots reference exactly one Admin or Agency identity.
CREATE TABLE admin_permissions (
 code text PRIMARY KEY, domain_code text NOT NULL, name text NOT NULL, description text,
 is_active boolean NOT NULL DEFAULT true, created_at timestamptz NOT NULL, updated_at timestamptz NOT NULL
);
CREATE TABLE admin_account_access (
 account_id text PRIMARY KEY,
 admin_id text UNIQUE REFERENCES admins(id) ON DELETE RESTRICT,
 agency_id text UNIQUE REFERENCES agency_accounts(id) ON DELETE RESTRICT,
 revision bigint NOT NULL DEFAULT 0 CHECK(revision>=0),
 created_at timestamptz NOT NULL, updated_at timestamptz NOT NULL,
 CHECK(num_nonnulls(admin_id,agency_id)=1)
);
CREATE TABLE admin_account_permissions (
 account_id text NOT NULL REFERENCES admin_account_access(account_id) ON DELETE RESTRICT,
 permission_code text NOT NULL REFERENCES admin_permissions(code) ON DELETE RESTRICT,
 PRIMARY KEY(account_id,permission_code)
);
CREATE TABLE admin_access_changes (
 id text PRIMARY KEY,
 actor_account_id text NOT NULL REFERENCES admin_account_access(account_id) ON DELETE RESTRICT,
 target_account_id text NOT NULL REFERENCES admin_account_access(account_id) ON DELETE RESTRICT,
 action text NOT NULL, before_state jsonb NOT NULL, after_state jsonb NOT NULL,
 revision bigint NOT NULL CHECK(revision>0), occurred_at timestamptz NOT NULL,
 UNIQUE(target_account_id,revision),
 CHECK(jsonb_typeof(before_state)='array' AND jsonb_typeof(after_state)='array')
);
CREATE INDEX admin_access_changes_cursor ON admin_access_changes(target_account_id,occurred_at DESC,id DESC);
CREATE FUNCTION reject_admin_access_history_rewrite() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN RAISE EXCEPTION 'Admin access history is append-only'; END $$;
CREATE TRIGGER admin_access_changes_append_only BEFORE UPDATE OR DELETE ON admin_access_changes FOR EACH ROW EXECUTE FUNCTION reject_admin_access_history_rewrite();
CREATE TABLE admin_permission_templates (
 code text PRIMARY KEY,name text NOT NULL,description text,is_active boolean NOT NULL DEFAULT true,
 revision bigint NOT NULL DEFAULT 0 CHECK(revision>=0),created_at timestamptz NOT NULL,updated_at timestamptz NOT NULL
);
CREATE TABLE admin_permission_template_permissions (
 template_code text NOT NULL REFERENCES admin_permission_templates(code) ON DELETE RESTRICT,
 permission_code text NOT NULL REFERENCES admin_permissions(code) ON DELETE RESTRICT,
 PRIMARY KEY(template_code,permission_code)
);

INSERT INTO admin_permissions(code,domain_code,name,created_at,updated_at) VALUES
 ('admin.agency.read','Agency','Xem Agency',CURRENT_TIMESTAMP,CURRENT_TIMESTAMP),
 ('admin.agency.create','Agency','Tạo Agency',CURRENT_TIMESTAMP,CURRENT_TIMESTAMP),
 ('admin.agency.update','Agency','Sửa Agency',CURRENT_TIMESTAMP,CURRENT_TIMESTAMP),
 ('admin.agency.status','Agency','Khóa, chuyển giao và mở khóa Agency',CURRENT_TIMESTAMP,CURRENT_TIMESTAMP),
 ('admin.client.read','Khách hàng','Xem khách hàng',CURRENT_TIMESTAMP,CURRENT_TIMESTAMP),
 ('admin.client.create','Khách hàng','Tạo khách sạn',CURRENT_TIMESTAMP,CURRENT_TIMESTAMP),
 ('admin.client.update','Khách hàng','Sửa thông tin khách sạn',CURRENT_TIMESTAMP,CURRENT_TIMESTAMP),
 ('admin.client.status','Khách hàng','Đổi trạng thái khách sạn',CURRENT_TIMESTAMP,CURRENT_TIMESTAMP),
 ('admin.ticket.read','Hỗ trợ','Xem ticket',CURRENT_TIMESTAMP,CURRENT_TIMESTAMP),
 ('admin.ticket.reply','Hỗ trợ','Phản hồi và đính kèm',CURRENT_TIMESTAMP,CURRENT_TIMESTAMP),
 ('admin.ticket.status','Hỗ trợ','Tiếp nhận và hoàn thành ticket',CURRENT_TIMESTAMP,CURRENT_TIMESTAMP),
 ('admin.ticket.transfer','Hỗ trợ','Chuyển bên xử lý ticket',CURRENT_TIMESTAMP,CURRENT_TIMESTAMP),
 ('admin.trial.read','Dùng thử','Xem đăng ký dùng thử',CURRENT_TIMESTAMP,CURRENT_TIMESTAMP),
 ('admin.trial.claim','Dùng thử','Nhận đăng ký dùng thử',CURRENT_TIMESTAMP,CURRENT_TIMESTAMP),
 ('admin.trial.status','Dùng thử','Hoàn thành, hủy và trả lại đăng ký dùng thử',CURRENT_TIMESTAMP,CURRENT_TIMESTAMP),
 ('admin.permission.read','Phân quyền','Xem danh mục quyền',CURRENT_TIMESTAMP,CURRENT_TIMESTAMP),
 ('admin.access.read','Phân quyền','Xem quyền tài khoản',CURRENT_TIMESTAMP,CURRENT_TIMESTAMP),
 ('admin.access.update','Phân quyền','Cấp và thu hồi quyền',CURRENT_TIMESTAMP,CURRENT_TIMESTAMP),
 ('admin.access.history','Phân quyền','Xem lịch sử phân quyền',CURRENT_TIMESTAMP,CURRENT_TIMESTAMP),
 ('admin.template.read','Phân quyền','Xem mẫu quyền',CURRENT_TIMESTAMP,CURRENT_TIMESTAMP),
 ('admin.template.update','Phân quyền','Quản lý mẫu quyền',CURRENT_TIMESTAMP,CURRENT_TIMESTAMP);
INSERT INTO admin_permission_templates(code,name,description,created_at,updated_at) VALUES
 ('AGENCY_STANDARD','Agency tiêu chuẩn','Quản lý khách hàng và hỗ trợ',CURRENT_TIMESTAMP,CURRENT_TIMESTAMP),
 ('AGENCY_SUPPORT','Chăm sóc khách hàng','Xem khách hàng và xử lý ticket',CURRENT_TIMESTAMP,CURRENT_TIMESTAMP),
 ('AGENCY_READ_ONLY','Chỉ xem','Xem khách hàng và ticket',CURRENT_TIMESTAMP,CURRENT_TIMESTAMP);
INSERT INTO admin_permission_template_permissions SELECT 'AGENCY_STANDARD',code FROM admin_permissions WHERE code LIKE 'admin.client.%' OR code LIKE 'admin.ticket.%' OR code LIKE 'admin.trial.%' OR code IN ('admin.permission.read','admin.template.read');
INSERT INTO admin_permission_template_permissions SELECT 'AGENCY_SUPPORT',code FROM admin_permissions WHERE code LIKE 'admin.ticket.%' OR code LIKE 'admin.trial.%' OR code IN ('admin.client.read','admin.permission.read','admin.template.read');
INSERT INTO admin_permission_template_permissions SELECT 'AGENCY_READ_ONLY',code FROM admin_permissions WHERE code IN ('admin.client.read','admin.ticket.read','admin.trial.read','admin.permission.read','admin.template.read');
-- The baseline seeds no Admin or Agency identities, so admin_account_access starts empty (dev seed / bootstrap populate it).

-- Reservation owns revocable short QR links. Raw link secrets and JWTs are never stored.
CREATE TABLE reservation_guest_links (
    id uuid PRIMARY KEY,
    reservation_id text NOT NULL UNIQUE REFERENCES reservations(id) ON DELETE CASCADE,
    token_hash varchar(64) NOT NULL UNIQUE CHECK (token_hash ~ '^[a-f0-9]{64}$'),
    created_at timestamptz NOT NULL
);
