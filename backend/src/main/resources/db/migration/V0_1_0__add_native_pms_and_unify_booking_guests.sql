-- Upgrade the immutable production v0.0.0 schema to v0.1.0.
-- Flyway owns the transaction and schema history. Stop old application writers for this release.
-- Never edit V0_0_0 or repair its checksum; its production checksum is -1362809792.
SET LOCAL lock_timeout = '5s';
SET LOCAL statement_timeout = '15min';

ALTER TABLE accommodations
    ADD COLUMN time_zone text NOT NULL DEFAULT 'Asia/Ho_Chi_Minh',
    ADD COLUMN pms_profile_id text;

-- Keep every existing reservation ID, code, time window and task/PMS foreign key.
-- Only finalized stays are CHECKED_OUT; expired but unfinalized stays still need checkout.
ALTER TABLE reservations
    ALTER COLUMN code DROP NOT NULL,
    ALTER COLUMN room_id DROP NOT NULL,
    ADD COLUMN booking_id text,
    ADD COLUMN room_type_id text,
    ADD COLUMN rate_plan text,
    ADD COLUMN base_amount bigint NOT NULL DEFAULT 0,
    ADD COLUMN room_total bigint NOT NULL DEFAULT 0,
    ADD COLUMN status text NOT NULL DEFAULT 'IN_HOUSE',
    ADD COLUMN checked_in_at timestamptz,
    ADD COLUMN checked_out_at timestamptz,
    ADD COLUMN created_at timestamptz NOT NULL DEFAULT now(),
    ADD COLUMN updated_at timestamptz NOT NULL DEFAULT now();
UPDATE reservations SET status='CHECKED_OUT', checked_out_at=checkout_finalized_at
    WHERE checkout_finalized_at IS NOT NULL;

ALTER TABLE reservations
    ADD CONSTRAINT reservations_booking_scope_uq UNIQUE(id, accommodation_id),
    ADD CONSTRAINT reservations_booking_identity_uq UNIQUE(id, booking_id, accommodation_id),
    ADD CONSTRAINT reservations_stay_check CHECK (booking_id IS NULL OR status NOT IN ('IN_HOUSE','CHECKED_OUT') OR (room_id IS NOT NULL AND code IS NOT NULL AND checked_in_at IS NOT NULL)),
    ADD CONSTRAINT reservations_status_check CHECK (status IN ('PENDING','IN_HOUSE','CHECKED_OUT','CANCELLED')),
    ADD CONSTRAINT reservations_rate_plan_check CHECK (rate_plan IS NULL OR rate_plan IN ('HOUR','DAY','OVERNIGHT')),
    ADD CONSTRAINT reservations_amount_check CHECK (base_amount >= 0 AND room_total >= 0),
    ADD CONSTRAINT reservations_assigned_check CHECK (code IS NULL OR room_id IS NOT NULL);

ALTER TABLE notifications DROP CONSTRAINT notifications_source_check;
ALTER TABLE notifications ADD CONSTRAINT notifications_source_check CHECK (
    (kind = 'CHANNEL_MESSAGE' AND request_id IS NULL AND channel_id IS NOT NULL AND message_id IS NOT NULL AND process_id IS NULL)
    OR (kind = 'PROCESS_BOTTLENECK' AND request_id IS NULL AND channel_id IS NULL AND message_id IS NULL AND process_id IS NOT NULL)
    OR (kind = 'CHECKOUT_REQUESTED' AND request_id IS NULL AND channel_id IS NULL AND message_id IS NULL AND process_id IS NULL)
    OR (kind NOT IN ('CHANNEL_MESSAGE', 'PROCESS_BOTTLENECK', 'CHECKOUT_REQUESTED') AND request_id IS NOT NULL AND channel_id IS NULL AND message_id IS NULL AND process_id IS NULL)
 );

-- ================================================================ v0.1.0 native PMS management
-- Text ids supplied by the application, accommodation-scoped composite keys (id, accommodation_id)
-- with composite foreign keys, money as whole VND in bigint. Cross-context foreign keys only guard
-- integrity; each context reads another through its public use cases. Reporting owns no table.

-- Property: accommodation time zone (business dates, nightly pricing, cash shifts) and the selected PMS profile.
ALTER TABLE accommodations ADD CONSTRAINT accommodations_pms_profile_fk
    FOREIGN KEY (pms_profile_id) REFERENCES pms_profiles (id) ON DELETE RESTRICT;
COMMENT ON COLUMN accommodations.time_zone IS 'IANA zone for business dates; nightly pricing, cash shifts and reports use it.';
COMMENT ON COLUMN accommodations.pms_profile_id IS 'NULL keeps the pre-0.1.0 behaviour; StayFlow enables native booking and billing.';

-- The native profile has no browser UI graph: the extension calls StayFlow APIs instead of reading a DOM.
INSERT INTO pms_profiles(id, version, definition) VALUES
 ('StayFlow', 1, '{"id": "StayFlow", "kind": "native", "displayName": "StayFlow PMS", "description": "Quản lý đặt phòng, thu chi, kho và hóa đơn ngay trong StayFlow"}'::jsonb);

-- ---------------------------------------------------------------- guest
CREATE TABLE guests (
    id text NOT NULL,
    accommodation_id text NOT NULL,
    code text NOT NULL,
    phone_hash text,
    email_hash text,
    nationality text,
    source text NOT NULL,
    tags text[] NOT NULL DEFAULT '{}',
    is_active boolean NOT NULL DEFAULT true,
    created_at timestamptz NOT NULL,
    updated_at timestamptz NOT NULL,
    CONSTRAINT guests_pkey PRIMARY KEY (id),
    CONSTRAINT guests_u1 UNIQUE (accommodation_id, code),
    CONSTRAINT guests_u2 UNIQUE (id, accommodation_id),
    CONSTRAINT guests_accommodation_fk FOREIGN KEY (accommodation_id) REFERENCES accommodations (id) ON DELETE RESTRICT,
    CONSTRAINT guests_source_check CHECK (source IN ('DIRECT','WALKIN','ZALO','FB','AGODA','BOOKING_COM','WEBSITE','OTA_OTHER')),
    CONSTRAINT guests_nationality_check CHECK (nationality IS NULL OR nationality ~ '^[A-Z]{2}$')
);
CREATE UNIQUE INDEX guests_phone_unique ON guests (accommodation_id, phone_hash) WHERE phone_hash IS NOT NULL;
CREATE UNIQUE INDEX guests_email_unique ON guests (accommodation_id, email_hash) WHERE email_hash IS NOT NULL;

CREATE TABLE guest_checkin_groups (
    id text NOT NULL,
    accommodation_id text NOT NULL,
    code text NOT NULL,
    check_in_date date NOT NULL,
    check_out_date date NOT NULL,
    purpose text NOT NULL,
    room_preference text NOT NULL,
    ota_source text NOT NULL,
    status text NOT NULL,
    token_hash text,
    expires_at timestamptz NOT NULL,
    created_at timestamptz NOT NULL,
    updated_at timestamptz NOT NULL,
    CONSTRAINT guest_checkin_groups_pkey PRIMARY KEY (id),
    CONSTRAINT guest_checkin_groups_u1 UNIQUE (accommodation_id, code),
    CONSTRAINT guest_checkin_groups_u2 UNIQUE (id, accommodation_id),
    CONSTRAINT guest_checkin_groups_token_unique UNIQUE (token_hash),
    CONSTRAINT guest_checkin_groups_accommodation_fk FOREIGN KEY (accommodation_id) REFERENCES accommodations (id) ON DELETE RESTRICT,
    CONSTRAINT guest_checkin_groups_code_check CHECK (code ~ '^[A-Z0-9]{6}$'),
    CONSTRAINT guest_checkin_groups_dates_check CHECK (check_out_date > check_in_date),
    CONSTRAINT guest_checkin_groups_status_check CHECK (status IN ('SUBMITTED','USED','EXPIRED')),
    CONSTRAINT guest_checkin_groups_token_check CHECK (token_hash IS NULL OR token_hash ~ '^[a-f0-9]{64}$'),
    CONSTRAINT guest_checkin_groups_purpose_check CHECK (purpose IN ('tour_group','business','family_event','leisure')),
    CONSTRAINT guest_checkin_groups_room_check CHECK (room_preference IN ('standard','superior','deluxe','family','suite')),
    CONSTRAINT guest_checkin_groups_ota_check CHECK (ota_source IN ('booking_com','agoda','traveloka','ivivu','vntrip','expedia',
        'airbnb','trip_com','mytour','klook','gotadi','other','not_online'))
);
CREATE INDEX guest_checkin_groups_expiry ON guest_checkin_groups (expires_at, id) WHERE status = 'SUBMITTED';

-- ---------------------------------------------------------------- pricing
CREATE TABLE room_type_rates (
    id text NOT NULL,
    accommodation_id text NOT NULL,
    room_type_id text NOT NULL,
    price_day bigint NOT NULL,
    price_first_hour bigint NOT NULL,
    price_extra_hour bigint NOT NULL,
    price_overnight bigint NOT NULL,
    created_at timestamptz NOT NULL,
    updated_at timestamptz NOT NULL,
    CONSTRAINT room_type_rates_pkey PRIMARY KEY (id),
    CONSTRAINT room_type_rates_u1 UNIQUE (room_type_id),
    CONSTRAINT room_type_rates_room_type_fk FOREIGN KEY (room_type_id, accommodation_id)
        REFERENCES room_types (id, accommodation_id) ON DELETE RESTRICT,
    CONSTRAINT room_type_rates_amount_check CHECK (price_day >= 0 AND price_first_hour >= 0 AND price_extra_hour >= 0 AND price_overnight >= 0)
);

CREATE TABLE seasonal_price_rules (
    id text NOT NULL,
    accommodation_id text NOT NULL,
    name text NOT NULL,
    room_type_id text,
    from_date date NOT NULL,
    to_date date NOT NULL,
    delta_pct integer NOT NULL,
    is_active boolean NOT NULL DEFAULT true,
    created_at timestamptz NOT NULL,
    updated_at timestamptz NOT NULL,
    CONSTRAINT seasonal_price_rules_pkey PRIMARY KEY (id),
    CONSTRAINT seasonal_price_rules_accommodation_fk FOREIGN KEY (accommodation_id) REFERENCES accommodations (id) ON DELETE RESTRICT,
    CONSTRAINT seasonal_price_rules_room_type_fk FOREIGN KEY (room_type_id, accommodation_id)
        REFERENCES room_types (id, accommodation_id) ON DELETE RESTRICT,
    CONSTRAINT seasonal_price_rules_dates_check CHECK (to_date >= from_date),
    CONSTRAINT seasonal_price_rules_pct_check CHECK (delta_pct BETWEEN -90 AND 500),
    CONSTRAINT seasonal_price_rules_name_check CHECK (char_length(name) BETWEEN 2 AND 120)
);
CREATE INDEX seasonal_price_rules_window ON seasonal_price_rules (accommodation_id, from_date, to_date) WHERE is_active;

CREATE TABLE vouchers (
    id text NOT NULL,
    accommodation_id text NOT NULL,
    code text NOT NULL,
    type text NOT NULL,
    value bigint NOT NULL,
    max_discount bigint NOT NULL DEFAULT 0,
    min_spend bigint NOT NULL DEFAULT 0,
    valid_from timestamptz,
    valid_to timestamptz,
    quota integer NOT NULL DEFAULT 0,
    used_count integer NOT NULL DEFAULT 0,
    is_active boolean NOT NULL DEFAULT true,
    version bigint NOT NULL DEFAULT 0,
    created_at timestamptz NOT NULL,
    updated_at timestamptz NOT NULL,
    CONSTRAINT vouchers_pkey PRIMARY KEY (id),
    CONSTRAINT vouchers_u1 UNIQUE (accommodation_id, code),
    CONSTRAINT vouchers_u2 UNIQUE (id, accommodation_id),
    CONSTRAINT vouchers_accommodation_fk FOREIGN KEY (accommodation_id) REFERENCES accommodations (id) ON DELETE RESTRICT,
    CONSTRAINT vouchers_code_check CHECK (code ~ '^[A-Z0-9][A-Z0-9_-]{1,39}$'),
    CONSTRAINT vouchers_type_check CHECK (type IN ('PERCENT','FIXED')),
    CONSTRAINT vouchers_value_check CHECK (value >= 1 AND (type <> 'PERCENT' OR value <= 100)),
    CONSTRAINT vouchers_amount_check CHECK (max_discount >= 0 AND min_spend >= 0),
    CONSTRAINT vouchers_quota_check CHECK (quota >= 0 AND used_count >= 0),
    CONSTRAINT vouchers_window_check CHECK (valid_from IS NULL OR valid_to IS NULL OR valid_to >= valid_from)
);

-- ---------------------------------------------------------------- booking
CREATE TABLE bookings (
    id text NOT NULL,
    accommodation_id text NOT NULL,
    code text NOT NULL,
    booker_guest_id text NOT NULL,
    source text NOT NULL,
    status text NOT NULL,
    check_in_at timestamptz NOT NULL,
    check_out_at timestamptz NOT NULL,
    voucher_code text,
    hold_expires_at timestamptz,
    note text,
    cancel_reason text,
    confirmed_at timestamptz,
    checked_in_at timestamptz,
    checked_out_at timestamptz,
    cancelled_at timestamptz,
    no_show_at timestamptz,
    created_by_actor_type text NOT NULL,
    created_by_actor_id text NOT NULL,
    version bigint NOT NULL DEFAULT 0,
    created_at timestamptz NOT NULL,
    updated_at timestamptz NOT NULL,
    CONSTRAINT bookings_pkey PRIMARY KEY (id),
    CONSTRAINT bookings_u1 UNIQUE (accommodation_id, code),
    CONSTRAINT bookings_u2 UNIQUE (id, accommodation_id),
    CONSTRAINT bookings_booker_fk FOREIGN KEY (booker_guest_id, accommodation_id) REFERENCES guests (id, accommodation_id) ON DELETE RESTRICT,
    CONSTRAINT bookings_source_check CHECK (source IN ('DIRECT','WALKIN','ZALO','FB','AGODA','BOOKING_COM','WEBSITE','OTA_OTHER')),
    CONSTRAINT bookings_status_check CHECK (status IN ('HOLD','CONFIRMED','CHECKED_IN','CHECKED_OUT','CANCELLED','NO_SHOW')),
    CONSTRAINT bookings_window_check CHECK (check_out_at > check_in_at),
    CONSTRAINT bookings_hold_check CHECK ((status = 'HOLD') = (hold_expires_at IS NOT NULL) OR status IN ('CANCELLED')),
    CONSTRAINT bookings_actor_check CHECK (created_by_actor_type IN ('OWNER','STAFF')),
    CONSTRAINT bookings_note_check CHECK (note IS NULL OR char_length(note) <= 500)
);
CREATE INDEX bookings_status_window ON bookings (accommodation_id, status, check_in_at);
CREATE INDEX bookings_hold_expiry ON bookings (hold_expires_at, id) WHERE status = 'HOLD';
CREATE INDEX bookings_no_show_scan ON bookings (check_in_at, id) WHERE status = 'CONFIRMED' AND checked_in_at IS NULL;
CREATE INDEX bookings_booker ON bookings (accommodation_id, booker_guest_id);

ALTER TABLE reservations ADD CONSTRAINT reservations_booking_fk
    FOREIGN KEY (booking_id, accommodation_id) REFERENCES bookings(id, accommodation_id) ON DELETE RESTRICT;
ALTER TABLE reservations ADD CONSTRAINT reservations_room_type_fk
    FOREIGN KEY (room_type_id, accommodation_id) REFERENCES room_types(id, accommodation_id) ON DELETE RESTRICT;
CREATE INDEX reservations_booking_idx ON reservations(booking_id);

CREATE TABLE booking_history (
    id text NOT NULL,
    accommodation_id text NOT NULL,
    booking_id text NOT NULL,
    action text NOT NULL,
    actor_type text,
    actor_id text,
    detail jsonb NOT NULL DEFAULT '{}'::jsonb,
    created_at timestamptz NOT NULL,
    CONSTRAINT booking_history_pkey PRIMARY KEY (id),
    CONSTRAINT booking_history_booking_fk FOREIGN KEY (booking_id, accommodation_id) REFERENCES bookings (id, accommodation_id) ON DELETE RESTRICT,
    CONSTRAINT booking_history_detail_check CHECK (jsonb_typeof(detail) = 'object'),
    CONSTRAINT booking_history_actor_check CHECK ((actor_type IS NULL) = (actor_id IS NULL))
);
CREATE INDEX booking_history_booking ON booking_history (booking_id, created_at, id);

CREATE TABLE booking_checkouts (
    id text NOT NULL,
    accommodation_id text NOT NULL,
    booking_id text NOT NULL,
    trigger_source text NOT NULL,
    inspection_required boolean NOT NULL,
    inspection_task_ids text[] NOT NULL DEFAULT '{}',
    inspection_completed_at timestamptz,
    charges_recorded_at timestamptz,
    charges_recorded_by text,
    invoice_printed_at timestamptz,
    invoice_printed_by text,
    key_returned_at timestamptz,
    key_returned_by text,
    finalized_at timestamptz,
    finalized_by text,
    initiated_at timestamptz NOT NULL,
    initiated_by text,
    created_at timestamptz NOT NULL,
    updated_at timestamptz NOT NULL,
    CONSTRAINT booking_checkouts_pkey PRIMARY KEY (id),
    CONSTRAINT booking_checkouts_u1 UNIQUE (booking_id),
    CONSTRAINT booking_checkouts_booking_fk FOREIGN KEY (booking_id, accommodation_id) REFERENCES bookings (id, accommodation_id) ON DELETE RESTRICT,
    CONSTRAINT booking_checkouts_trigger_check CHECK (trigger_source IN ('RECEPTION','GUEST')),
    CONSTRAINT booking_checkouts_order_check CHECK (
        (key_returned_at IS NULL OR charges_recorded_at IS NOT NULL) AND (finalized_at IS NULL OR key_returned_at IS NOT NULL))
);

CREATE TABLE voucher_redemptions (
    id text NOT NULL,
    accommodation_id text NOT NULL,
    voucher_id text NOT NULL,
    booking_id text NOT NULL,
    discount_amount bigint NOT NULL,
    redeemed_at timestamptz NOT NULL,
    CONSTRAINT voucher_redemptions_pkey PRIMARY KEY (id),
    CONSTRAINT voucher_redemptions_u1 UNIQUE (voucher_id, booking_id),
    CONSTRAINT voucher_redemptions_voucher_fk FOREIGN KEY (voucher_id, accommodation_id) REFERENCES vouchers (id, accommodation_id) ON DELETE RESTRICT,
    CONSTRAINT voucher_redemptions_booking_fk FOREIGN KEY (booking_id, accommodation_id) REFERENCES bookings (id, accommodation_id) ON DELETE RESTRICT,
    CONSTRAINT voucher_redemptions_amount_check CHECK (discount_amount >= 0)
);
CREATE INDEX voucher_redemptions_booking ON voucher_redemptions (booking_id);

-- Identity documents are encrypted (AES-256-GCM, AAD accommodationId|identityId) and purged after checkout.
-- Only the keyed hash and coarse statistics survive the purge.
CREATE TABLE guest_common (
    id text NOT NULL,
    accommodation_id text NOT NULL,
    guest_id text,
    checkin_group_id text,
    booking_id text,
    reservation_id text,
    is_primary boolean NOT NULL DEFAULT false,
    role text,
    age_group text,
    gender text,
    birth_year integer,
    nationality text,
    identity_hash text,
    purge_after timestamptz,
    purged_at timestamptz,
    created_at timestamptz NOT NULL,
    updated_at timestamptz NOT NULL,
    CONSTRAINT guest_common_pkey PRIMARY KEY (id),
    CONSTRAINT guest_common_u2 UNIQUE (id, accommodation_id),
    CONSTRAINT guest_common_guest_fk FOREIGN KEY (guest_id, accommodation_id) REFERENCES guests (id, accommodation_id) ON DELETE RESTRICT,
    CONSTRAINT guest_common_group_fk FOREIGN KEY (checkin_group_id, accommodation_id)
        REFERENCES guest_checkin_groups (id, accommodation_id) ON DELETE RESTRICT,
    CONSTRAINT guest_common_booking_fk FOREIGN KEY (booking_id, accommodation_id) REFERENCES bookings (id, accommodation_id) ON DELETE RESTRICT,
    CONSTRAINT guest_common_reservation_fk FOREIGN KEY (reservation_id, booking_id, accommodation_id) REFERENCES reservations(id, booking_id, accommodation_id) ON DELETE RESTRICT,
    CONSTRAINT guest_common_reservation_booking_check CHECK (reservation_id IS NULL OR booking_id IS NOT NULL),
    CONSTRAINT guest_common_role_check CHECK (role IN ('REPRESENTATIVE','MEMBER')),
    CONSTRAINT guest_common_age_check CHECK (age_group IN ('ADULT','CHILD')),
    CONSTRAINT guest_common_gender_check CHECK (gender IS NULL OR gender IN ('female','male','other')),
    CONSTRAINT guest_common_birth_year_check CHECK (birth_year IS NULL OR birth_year BETWEEN 1900 AND 2200),
    CONSTRAINT guest_common_nationality_check CHECK (nationality IS NULL OR nationality ~ '^[A-Z]{2}$'),
    CONSTRAINT guest_common_hash_check CHECK (identity_hash IS NULL OR identity_hash ~ '^[a-f0-9]{64}$')
);
CREATE INDEX guest_common_hash ON guest_common (accommodation_id, identity_hash) WHERE identity_hash IS NOT NULL;
CREATE INDEX guest_common_group ON guest_common (checkin_group_id) WHERE checkin_group_id IS NOT NULL;
CREATE INDEX guest_common_booking ON guest_common (booking_id) WHERE booking_id IS NOT NULL;
CREATE INDEX guest_common_purge_due ON guest_common (purge_after, id) WHERE purged_at IS NULL AND purge_after IS NOT NULL;

CREATE TABLE guest_sensitive (
    common_id text PRIMARY KEY REFERENCES guest_common(id) ON DELETE CASCADE,
    key_id text NOT NULL,
    nonce text NOT NULL,
    ciphertext text NOT NULL
);
COMMENT ON TABLE guest_sensitive IS 'AES-256-GCM personal data; deleted at checkout, reservation expiry or guest request.';


-- ---------------------------------------------------------------- finance (billing records cash through it)
CREATE TABLE cash_shifts (
    id text NOT NULL,
    accommodation_id text NOT NULL,
    business_date date NOT NULL,
    sequence integer NOT NULL,
    mode_at_open text NOT NULL,
    status text NOT NULL,
    opening_cash bigint NOT NULL,
    expected_cash bigint,
    counted_cash bigint,
    variance bigint,
    counted_denominations jsonb,
    close_method text,
    open_note text,
    handover_note text,
    opened_by_actor_type text NOT NULL,
    opened_by_actor_id text NOT NULL,
    closed_by_actor_type text,
    closed_by_actor_id text,
    opened_at timestamptz NOT NULL,
    closed_at timestamptz,
    created_at timestamptz NOT NULL,
    updated_at timestamptz NOT NULL,
    CONSTRAINT cash_shifts_pkey PRIMARY KEY (id),
    CONSTRAINT cash_shifts_u1 UNIQUE (accommodation_id, business_date, sequence),
    CONSTRAINT cash_shifts_u2 UNIQUE (id, accommodation_id),
    CONSTRAINT cash_shifts_accommodation_fk FOREIGN KEY (accommodation_id) REFERENCES accommodations (id) ON DELETE RESTRICT,
    CONSTRAINT cash_shifts_sequence_check CHECK (sequence >= 1),
    CONSTRAINT cash_shifts_mode_check CHECK (mode_at_open IN ('DAILY','HANDOVER')),
    CONSTRAINT cash_shifts_status_check CHECK (status IN ('OPEN','CLOSED')),
    CONSTRAINT cash_shifts_opening_check CHECK (opening_cash >= 0),
    CONSTRAINT cash_shifts_close_method_check CHECK (close_method IS NULL OR close_method IN ('MANUAL','QUICK_SYSTEM')),
    CONSTRAINT cash_shifts_closed_check CHECK ((status = 'CLOSED') = (closed_at IS NOT NULL AND close_method IS NOT NULL
        AND expected_cash IS NOT NULL AND counted_cash IS NOT NULL AND variance IS NOT NULL)),
    CONSTRAINT cash_shifts_variance_check CHECK (variance IS NULL OR variance = counted_cash - expected_cash)
);
CREATE UNIQUE INDEX cash_shifts_one_open ON cash_shifts (accommodation_id) WHERE status = 'OPEN';

CREATE TABLE cash_entries (
    id text NOT NULL,
    accommodation_id text NOT NULL,
    cash_shift_id text,
    business_date date NOT NULL,
    direction text NOT NULL,
    group_code text NOT NULL,
    amount bigint NOT NULL,
    method text NOT NULL,
    ref_type text,
    ref_id text,
    note text,
    status text NOT NULL,
    void_reason text,
    voided_at timestamptz,
    voided_by_actor_type text,
    voided_by_actor_id text,
    void_of_id text,
    idempotency_key text,
    request_fingerprint text,
    created_by_actor_type text,
    created_by_actor_id text,
    created_at timestamptz NOT NULL,
    updated_at timestamptz NOT NULL,
    CONSTRAINT cash_entries_pkey PRIMARY KEY (id),
    CONSTRAINT cash_entries_u2 UNIQUE (id, accommodation_id),
    CONSTRAINT cash_entries_void_of_unique UNIQUE (void_of_id),
    CONSTRAINT cash_entries_shift_fk FOREIGN KEY (cash_shift_id, accommodation_id) REFERENCES cash_shifts (id, accommodation_id) ON DELETE RESTRICT,
    CONSTRAINT cash_entries_void_of_fk FOREIGN KEY (void_of_id, accommodation_id) REFERENCES cash_entries (id, accommodation_id) ON DELETE RESTRICT,
    CONSTRAINT cash_entries_accommodation_fk FOREIGN KEY (accommodation_id) REFERENCES accommodations (id) ON DELETE RESTRICT,
    CONSTRAINT cash_entries_direction_check CHECK (direction IN ('IN','OUT')),
    CONSTRAINT cash_entries_group_check CHECK (group_code IN ('ROOM_PAYMENT','SERVICE','DEPOSIT','REFUND','UTILITY','SALARY','SUPPLIER','OTHER_IN','OTHER_OUT')),
    CONSTRAINT cash_entries_amount_check CHECK (amount >= 1),
    CONSTRAINT cash_entries_method_check CHECK (method IN ('CASH','CARD','BANK_TRANSFER','EWALLET','OTA_COLLECT')),
    CONSTRAINT cash_entries_ref_check CHECK ((ref_type IS NULL) = (ref_id IS NULL)
        AND (ref_type IS NULL OR ref_type IN ('PAYMENT','DEBT_SETTLEMENT','SERVICE_ORDER','TASK','CASH_ENTRY_VOID'))),
    CONSTRAINT cash_entries_status_check CHECK (status IN ('POSTED','VOID')),
    CONSTRAINT cash_entries_void_check CHECK ((status = 'VOID') = (voided_at IS NOT NULL AND void_reason IS NOT NULL)),
    CONSTRAINT cash_entries_idempotency_check CHECK ((idempotency_key IS NULL) = (request_fingerprint IS NULL))
);
CREATE UNIQUE INDEX cash_entries_idempotency ON cash_entries (accommodation_id, idempotency_key) WHERE idempotency_key IS NOT NULL;
CREATE INDEX cash_entries_shift ON cash_entries (cash_shift_id) WHERE cash_shift_id IS NOT NULL;
CREATE INDEX cash_entries_date ON cash_entries (accommodation_id, business_date, id);
CREATE INDEX cash_entries_ref ON cash_entries (ref_type, ref_id) WHERE ref_id IS NOT NULL;

-- ---------------------------------------------------------------- billing
CREATE TABLE folios (
    id text NOT NULL,
    accommodation_id text NOT NULL,
    booking_id text NOT NULL,
    status text NOT NULL,
    closed_at timestamptz,
    created_at timestamptz NOT NULL,
    updated_at timestamptz NOT NULL,
    CONSTRAINT folios_pkey PRIMARY KEY (id),
    CONSTRAINT folios_u1 UNIQUE (booking_id),
    CONSTRAINT folios_u2 UNIQUE (id, accommodation_id),
    CONSTRAINT folios_booking_fk FOREIGN KEY (booking_id, accommodation_id) REFERENCES bookings (id, accommodation_id) ON DELETE RESTRICT,
    CONSTRAINT folios_status_check CHECK (status IN ('OPEN','CLOSED')),
    CONSTRAINT folios_closed_check CHECK ((status = 'CLOSED') = (closed_at IS NOT NULL))
);

CREATE TABLE folio_charges (
    id text NOT NULL,
    accommodation_id text NOT NULL,
    folio_id text NOT NULL,
    type text NOT NULL,
    description text NOT NULL,
    quantity integer NOT NULL,
    unit_amount bigint NOT NULL,
    amount bigint NOT NULL,
    ref_type text,
    ref_id text,
    created_by_actor_type text,
    created_by_actor_id text,
    created_at timestamptz NOT NULL,
    updated_at timestamptz NOT NULL,
    CONSTRAINT folio_charges_pkey PRIMARY KEY (id),
    CONSTRAINT folio_charges_folio_fk FOREIGN KEY (folio_id, accommodation_id) REFERENCES folios (id, accommodation_id) ON DELETE RESTRICT,
    CONSTRAINT folio_charges_type_check CHECK (type IN ('ROOM','DISCOUNT','SURCHARGE','SERVICE','EXTRA','ADJUSTMENT','CANCELLATION_FEE')),
    CONSTRAINT folio_charges_quantity_check CHECK (quantity >= 1),
    CONSTRAINT folio_charges_sign_check CHECK (
        CASE type WHEN 'DISCOUNT' THEN amount <= 0 WHEN 'ADJUSTMENT' THEN amount <> 0 ELSE amount >= 0 END),
    CONSTRAINT folio_charges_ref_check CHECK ((ref_type IS NULL) = (ref_id IS NULL)),
    CONSTRAINT folio_charges_description_check CHECK (char_length(description) BETWEEN 1 AND 300)
);
CREATE UNIQUE INDEX folio_charges_ref_once ON folio_charges (folio_id, type, ref_type, ref_id) WHERE ref_id IS NOT NULL;
CREATE INDEX folio_charges_folio ON folio_charges (folio_id, created_at, id);

CREATE TABLE payments (
    id text NOT NULL,
    accommodation_id text NOT NULL,
    folio_id text NOT NULL,
    kind text NOT NULL,
    method text NOT NULL,
    amount bigint NOT NULL,
    idempotency_key text NOT NULL,
    request_fingerprint text NOT NULL,
    reference text,
    note text,
    cash_entry_id text NOT NULL,
    cash_shift_id text,
    received_by_actor_type text NOT NULL,
    received_by_actor_id text NOT NULL,
    paid_at timestamptz NOT NULL,
    created_at timestamptz NOT NULL,
    updated_at timestamptz NOT NULL,
    CONSTRAINT payments_pkey PRIMARY KEY (id),
    CONSTRAINT payments_u1 UNIQUE (accommodation_id, idempotency_key),
    CONSTRAINT payments_cash_entry_unique UNIQUE (cash_entry_id),
    CONSTRAINT payments_folio_fk FOREIGN KEY (folio_id, accommodation_id) REFERENCES folios (id, accommodation_id) ON DELETE RESTRICT,
    CONSTRAINT payments_cash_entry_fk FOREIGN KEY (cash_entry_id, accommodation_id) REFERENCES cash_entries (id, accommodation_id) ON DELETE RESTRICT,
    CONSTRAINT payments_cash_shift_fk FOREIGN KEY (cash_shift_id, accommodation_id) REFERENCES cash_shifts (id, accommodation_id) ON DELETE RESTRICT,
    CONSTRAINT payments_kind_check CHECK (kind IN ('PAYMENT','REFUND')),
    CONSTRAINT payments_method_check CHECK (method IN ('CASH','CARD','BANK_TRANSFER','EWALLET','OTA_COLLECT')),
    CONSTRAINT payments_amount_check CHECK (amount >= 1),
    CONSTRAINT payments_actor_check CHECK (received_by_actor_type IN ('OWNER','STAFF'))
);
CREATE INDEX payments_folio ON payments (folio_id, paid_at, id);

-- ---------------------------------------------------------------- inventory
CREATE TABLE suppliers (
    id text NOT NULL,
    accommodation_id text NOT NULL,
    code text NOT NULL,
    name text NOT NULL,
    phone text,
    email text,
    tax_code text,
    address text,
    note text,
    is_active boolean NOT NULL DEFAULT true,
    created_at timestamptz NOT NULL,
    updated_at timestamptz NOT NULL,
    CONSTRAINT suppliers_pkey PRIMARY KEY (id),
    CONSTRAINT suppliers_u1 UNIQUE (accommodation_id, code),
    CONSTRAINT suppliers_u2 UNIQUE (id, accommodation_id),
    CONSTRAINT suppliers_accommodation_fk FOREIGN KEY (accommodation_id) REFERENCES accommodations (id) ON DELETE RESTRICT,
    CONSTRAINT suppliers_name_check CHECK (char_length(name) BETWEEN 1 AND 160),
    CONSTRAINT suppliers_lengths_check CHECK ((phone IS NULL OR char_length(phone) <= 40) AND (tax_code IS NULL OR char_length(tax_code) <= 40)
        AND (address IS NULL OR char_length(address) <= 300))
);

CREATE TABLE catalog_items (
    id text NOT NULL,
    accommodation_id text NOT NULL,
    code text NOT NULL,
    name text NOT NULL,
    type text NOT NULL,
    item_group text NOT NULL,
    unit text NOT NULL,
    price bigint NOT NULL,
    has_vat boolean NOT NULL DEFAULT false,
    stock integer NOT NULL DEFAULT 0,
    low_threshold integer NOT NULL DEFAULT 0,
    is_active boolean NOT NULL DEFAULT true,
    created_at timestamptz NOT NULL,
    updated_at timestamptz NOT NULL,
    CONSTRAINT catalog_items_pkey PRIMARY KEY (id),
    CONSTRAINT catalog_items_u1 UNIQUE (accommodation_id, code),
    CONSTRAINT catalog_items_u2 UNIQUE (id, accommodation_id),
    CONSTRAINT catalog_items_accommodation_fk FOREIGN KEY (accommodation_id) REFERENCES accommodations (id) ON DELETE RESTRICT,
    CONSTRAINT catalog_items_type_check CHECK (type IN ('GOODS','SERVICE')),
    CONSTRAINT catalog_items_group_check CHECK (item_group IN ('FNB','MINIBAR','SPA','LAUNDRY','TRANSPORT','OTHER')),
    CONSTRAINT catalog_items_price_check CHECK (price >= 0),
    CONSTRAINT catalog_items_stock_check CHECK (stock >= 0 AND (type = 'GOODS' OR stock = 0)),
    CONSTRAINT catalog_items_threshold_check CHECK (low_threshold >= 0),
    CONSTRAINT catalog_items_name_check CHECK (char_length(name) BETWEEN 1 AND 160)
);

CREATE TABLE inventory_documents (
    id text NOT NULL,
    accommodation_id text NOT NULL,
    code text NOT NULL,
    type text NOT NULL,
    status text NOT NULL,
    supplier_id text,
    document_date date NOT NULL,
    create_ap boolean NOT NULL DEFAULT false,
    due_date date,
    total bigint NOT NULL DEFAULT 0,
    note text,
    void_reason text,
    posted_at timestamptz,
    voided_at timestamptz,
    created_by_actor_type text NOT NULL,
    created_by_actor_id text NOT NULL,
    posted_by_actor_type text,
    posted_by_actor_id text,
    voided_by_actor_type text,
    voided_by_actor_id text,
    created_at timestamptz NOT NULL,
    updated_at timestamptz NOT NULL,
    CONSTRAINT inventory_documents_pkey PRIMARY KEY (id),
    CONSTRAINT inventory_documents_u1 UNIQUE (accommodation_id, code),
    CONSTRAINT inventory_documents_u2 UNIQUE (id, accommodation_id),
    CONSTRAINT inventory_documents_supplier_fk FOREIGN KEY (supplier_id, accommodation_id) REFERENCES suppliers (id, accommodation_id) ON DELETE RESTRICT,
    CONSTRAINT inventory_documents_type_check CHECK (type IN ('IN','OUT','ADJUST','STOCKTAKE')),
    CONSTRAINT inventory_documents_status_check CHECK (status IN ('DRAFT','POSTED','VOID')),
    CONSTRAINT inventory_documents_ap_check CHECK (NOT create_ap OR (type = 'IN' AND supplier_id IS NOT NULL)),
    CONSTRAINT inventory_documents_total_check CHECK (total >= 0),
    CONSTRAINT inventory_documents_posted_check CHECK (status = 'DRAFT' OR posted_at IS NOT NULL OR voided_at IS NOT NULL),
    CONSTRAINT inventory_documents_void_check CHECK ((status = 'VOID') = (voided_at IS NOT NULL AND void_reason IS NOT NULL))
);
CREATE INDEX inventory_documents_list ON inventory_documents (accommodation_id, document_date DESC, id DESC);

CREATE TABLE inventory_document_lines (
    id text NOT NULL,
    accommodation_id text NOT NULL,
    document_id text NOT NULL,
    item_id text NOT NULL,
    qty integer NOT NULL,
    unit_cost bigint NOT NULL DEFAULT 0,
    line_total bigint NOT NULL,
    created_at timestamptz NOT NULL,
    CONSTRAINT inventory_document_lines_pkey PRIMARY KEY (id),
    CONSTRAINT inventory_document_lines_document_fk FOREIGN KEY (document_id, accommodation_id)
        REFERENCES inventory_documents (id, accommodation_id) ON DELETE RESTRICT,
    CONSTRAINT inventory_document_lines_item_fk FOREIGN KEY (item_id, accommodation_id) REFERENCES catalog_items (id, accommodation_id) ON DELETE RESTRICT,
    CONSTRAINT inventory_document_lines_cost_check CHECK (unit_cost >= 0)
);
CREATE INDEX inventory_document_lines_document ON inventory_document_lines (document_id);

CREATE TABLE inventory_movements (
    id text NOT NULL,
    accommodation_id text NOT NULL,
    item_id text NOT NULL,
    source text NOT NULL,
    source_id text NOT NULL,
    qty_delta integer NOT NULL,
    stock_before integer NOT NULL,
    stock_after integer NOT NULL,
    unit_cost bigint NOT NULL DEFAULT 0,
    note text,
    created_at timestamptz NOT NULL,
    CONSTRAINT inventory_movements_pkey PRIMARY KEY (id),
    CONSTRAINT inventory_movements_item_fk FOREIGN KEY (item_id, accommodation_id) REFERENCES catalog_items (id, accommodation_id) ON DELETE RESTRICT,
    CONSTRAINT inventory_movements_source_check CHECK (source IN ('DOCUMENT','DOCUMENT_VOID','SERVICE_ORDER','SERVICE_ORDER_REVERSAL')),
    CONSTRAINT inventory_movements_delta_check CHECK (qty_delta <> 0 AND stock_after = stock_before + qty_delta AND stock_after >= 0),
    CONSTRAINT inventory_movements_cost_check CHECK (unit_cost >= 0)
);
CREATE INDEX inventory_movements_item ON inventory_movements (item_id, created_at, id);
CREATE INDEX inventory_movements_source ON inventory_movements (source, source_id);

CREATE TABLE service_orders (
    id text NOT NULL,
    accommodation_id text NOT NULL,
    code text NOT NULL,
    type text NOT NULL,
    booking_id text,
    customer_name text,
    status text NOT NULL,
    total bigint NOT NULL DEFAULT 0,
    payment_method text,
    cash_entry_id text,
    note text,
    served_at timestamptz,
    cancelled_at timestamptz,
    cancel_reason text,
    version bigint NOT NULL DEFAULT 0,
    created_by_actor_type text NOT NULL,
    created_by_actor_id text NOT NULL,
    created_at timestamptz NOT NULL,
    updated_at timestamptz NOT NULL,
    CONSTRAINT service_orders_pkey PRIMARY KEY (id),
    CONSTRAINT service_orders_u1 UNIQUE (accommodation_id, code),
    CONSTRAINT service_orders_u2 UNIQUE (id, accommodation_id),
    CONSTRAINT service_orders_booking_fk FOREIGN KEY (booking_id, accommodation_id) REFERENCES bookings (id, accommodation_id) ON DELETE RESTRICT,
    CONSTRAINT service_orders_cash_entry_fk FOREIGN KEY (cash_entry_id, accommodation_id) REFERENCES cash_entries (id, accommodation_id) ON DELETE RESTRICT,
    CONSTRAINT service_orders_type_check CHECK (type IN ('FNB','SPA','LAUNDRY','TRANSPORT','OTHER')),
    CONSTRAINT service_orders_status_check CHECK (status IN ('NEW','PREPARING','SERVED','CANCELLED')),
    CONSTRAINT service_orders_party_check CHECK (booking_id IS NOT NULL OR customer_name IS NOT NULL),
    CONSTRAINT service_orders_walkin_payment_check CHECK (booking_id IS NULL OR (payment_method IS NULL AND cash_entry_id IS NULL)),
    CONSTRAINT service_orders_method_check CHECK (payment_method IS NULL OR payment_method IN ('CASH','CARD','BANK_TRANSFER','EWALLET','OTA_COLLECT')),
    CONSTRAINT service_orders_total_check CHECK (total >= 0)
);
CREATE INDEX service_orders_list ON service_orders (accommodation_id, status, created_at DESC, id DESC);
CREATE INDEX service_orders_booking ON service_orders (booking_id) WHERE booking_id IS NOT NULL;

CREATE TABLE service_order_items (
    id text NOT NULL,
    accommodation_id text NOT NULL,
    order_id text NOT NULL,
    item_id text NOT NULL,
    item_name text NOT NULL,
    qty integer NOT NULL,
    unit_price bigint NOT NULL,
    line_total bigint NOT NULL,
    created_at timestamptz NOT NULL,
    CONSTRAINT service_order_items_pkey PRIMARY KEY (id),
    CONSTRAINT service_order_items_order_fk FOREIGN KEY (order_id, accommodation_id) REFERENCES service_orders (id, accommodation_id) ON DELETE RESTRICT,
    CONSTRAINT service_order_items_item_fk FOREIGN KEY (item_id, accommodation_id) REFERENCES catalog_items (id, accommodation_id) ON DELETE RESTRICT,
    CONSTRAINT service_order_items_qty_check CHECK (qty >= 1 AND unit_price >= 0 AND line_total = qty * unit_price)
);
CREATE INDEX service_order_items_order ON service_order_items (order_id);

-- ---------------------------------------------------------------- finance: debts
CREATE TABLE debts (
    id text NOT NULL,
    accommodation_id text NOT NULL,
    code text NOT NULL,
    kind text NOT NULL,
    supplier_id text,
    booking_id text,
    source_type text,
    source_id text,
    party_name text NOT NULL,
    total bigint NOT NULL,
    settled bigint NOT NULL DEFAULT 0,
    due_date date,
    status text NOT NULL,
    note text,
    version bigint NOT NULL DEFAULT 0,
    created_by_actor_type text,
    created_by_actor_id text,
    created_at timestamptz NOT NULL,
    updated_at timestamptz NOT NULL,
    CONSTRAINT debts_pkey PRIMARY KEY (id),
    CONSTRAINT debts_u1 UNIQUE (accommodation_id, code),
    CONSTRAINT debts_u2 UNIQUE (id, accommodation_id),
    CONSTRAINT debts_supplier_fk FOREIGN KEY (supplier_id, accommodation_id) REFERENCES suppliers (id, accommodation_id) ON DELETE RESTRICT,
    CONSTRAINT debts_booking_fk FOREIGN KEY (booking_id, accommodation_id) REFERENCES bookings (id, accommodation_id) ON DELETE RESTRICT,
    CONSTRAINT debts_kind_check CHECK (kind IN ('AR','AP')),
    CONSTRAINT debts_party_check CHECK ((kind = 'AP' OR supplier_id IS NULL) AND (kind = 'AR' OR booking_id IS NULL)),
    CONSTRAINT debts_source_check CHECK ((source_type IS NULL) = (source_id IS NULL)),
    CONSTRAINT debts_amount_check CHECK (total >= 1 AND settled >= 0 AND settled <= total),
    CONSTRAINT debts_status_check CHECK (status IN ('OPEN','PARTIAL','SETTLED','VOID')),
    CONSTRAINT debts_name_check CHECK (char_length(party_name) BETWEEN 1 AND 160)
);
CREATE UNIQUE INDEX debts_source_active ON debts (accommodation_id, source_type, source_id) WHERE source_id IS NOT NULL AND status <> 'VOID';
CREATE INDEX debts_list ON debts (accommodation_id, kind, status);

CREATE TABLE debt_settlements (
    id text NOT NULL,
    accommodation_id text NOT NULL,
    debt_id text NOT NULL,
    amount bigint NOT NULL,
    method text NOT NULL,
    cash_entry_id text NOT NULL,
    reference text,
    note text,
    idempotency_key text NOT NULL,
    request_fingerprint text NOT NULL,
    created_by_actor_type text NOT NULL,
    created_by_actor_id text NOT NULL,
    created_at timestamptz NOT NULL,
    CONSTRAINT debt_settlements_pkey PRIMARY KEY (id),
    CONSTRAINT debt_settlements_u1 UNIQUE (accommodation_id, idempotency_key),
    CONSTRAINT debt_settlements_debt_fk FOREIGN KEY (debt_id, accommodation_id) REFERENCES debts (id, accommodation_id) ON DELETE RESTRICT,
    CONSTRAINT debt_settlements_cash_entry_fk FOREIGN KEY (cash_entry_id, accommodation_id)
        REFERENCES cash_entries (id, accommodation_id) ON DELETE RESTRICT,
    CONSTRAINT debt_settlements_amount_check CHECK (amount >= 1),
    CONSTRAINT debt_settlements_method_check CHECK (method IN ('CASH','CARD','BANK_TRANSFER','EWALLET','OTA_COLLECT'))
);
CREATE INDEX debt_settlements_debt ON debt_settlements (debt_id, created_at, id);

-- ---------------------------------------------------------------- einvoice
CREATE TABLE einvoices (
    id text NOT NULL,
    accommodation_id text NOT NULL,
    code text NOT NULL,
    booking_id text,
    issue_mode text NOT NULL,
    provider text,
    status text NOT NULL,
    buyer_name text NOT NULL,
    buyer_legal_name text,
    buyer_tax_code text,
    buyer_address text,
    buyer_email text,
    buyer_phone text,
    seller_name text,
    seller_tax_code text,
    seller_address text,
    seller_phone text,
    seller_email text,
    seller_bank_account text,
    seller_bank_name text,
    serial text NOT NULL,
    template text,
    payment_method text NOT NULL DEFAULT 'TM/CK',
    base_amount bigint NOT NULL,
    vat_percent integer NOT NULL,
    vat_amount bigint NOT NULL,
    total bigint NOT NULL,
    invoice_no text,
    lookup_code text,
    lookup_url text,
    issued_at timestamptz,
    exported_at timestamptz,
    provider_ref_id text,
    provider_external_id text,
    provider_transaction_id text,
    provider_outcome_unknown boolean NOT NULL DEFAULT false,
    preview_url text,
    preview_expires_at timestamptz,
    reconcile_attempts integer NOT NULL DEFAULT 0,
    next_reconcile_at timestamptz,
    reconcile_lease_until timestamptz,
    status_source text,
    cancel_reason text,
    note text,
    version bigint NOT NULL DEFAULT 0,
    created_by_actor_type text,
    created_by_actor_id text,
    created_at timestamptz NOT NULL,
    updated_at timestamptz NOT NULL,
    CONSTRAINT einvoices_pkey PRIMARY KEY (id),
    CONSTRAINT einvoices_u1 UNIQUE (accommodation_id, code),
    CONSTRAINT einvoices_u2 UNIQUE (id, accommodation_id),
    CONSTRAINT einvoices_ref_unique UNIQUE (provider_ref_id),
    CONSTRAINT einvoices_booking_fk FOREIGN KEY (booking_id, accommodation_id) REFERENCES bookings (id, accommodation_id) ON DELETE RESTRICT,
    CONSTRAINT einvoices_accommodation_fk FOREIGN KEY (accommodation_id) REFERENCES accommodations (id) ON DELETE RESTRICT,
    CONSTRAINT einvoices_mode_check CHECK (issue_mode IN ('MANUAL_DRAFT','PROVIDER_API')),
    CONSTRAINT einvoices_provider_check CHECK (provider IS NULL OR provider = 'MISA'),
    CONSTRAINT einvoices_status_check CHECK (status IN ('DRAFT','EXPORTED','REVIEWED','ISSUING','AWAITING_SIGNATURE','PROCESSING',
        'ISSUED','FAILED','CANCELLED')),
    CONSTRAINT einvoices_amount_check CHECK (base_amount > 0 AND vat_percent BETWEEN 0 AND 100 AND vat_amount >= 0 AND total = base_amount + vat_amount),
    CONSTRAINT einvoices_issued_check CHECK (status <> 'ISSUED' OR (invoice_no IS NOT NULL AND issued_at IS NOT NULL)),
    CONSTRAINT einvoices_status_source_check CHECK (status_source IS NULL OR status_source IN ('MANUAL_OPERATOR','PROVIDER_API','RECONCILE'))
);
CREATE UNIQUE INDEX einvoices_booking_active ON einvoices (booking_id) WHERE booking_id IS NOT NULL AND status <> 'CANCELLED';
CREATE INDEX einvoices_list ON einvoices (accommodation_id, status, created_at DESC, id DESC);
CREATE INDEX einvoices_reconcile_due ON einvoices (next_reconcile_at, id) WHERE status IN ('ISSUING','PROCESSING');

CREATE TABLE einvoice_lines (
    id text NOT NULL,
    accommodation_id text NOT NULL,
    einvoice_id text NOT NULL,
    line_no integer NOT NULL,
    description text NOT NULL,
    unit text NOT NULL,
    quantity integer NOT NULL,
    unit_price bigint NOT NULL,
    amount bigint NOT NULL,
    vat_percent integer NOT NULL,
    vat_amount bigint NOT NULL,
    total bigint NOT NULL,
    ref_type text,
    ref_id text,
    CONSTRAINT einvoice_lines_pkey PRIMARY KEY (id),
    CONSTRAINT einvoice_lines_u1 UNIQUE (einvoice_id, line_no),
    CONSTRAINT einvoice_lines_invoice_fk FOREIGN KEY (einvoice_id, accommodation_id) REFERENCES einvoices (id, accommodation_id) ON DELETE CASCADE,
    CONSTRAINT einvoice_lines_check CHECK (line_no >= 1 AND quantity >= 1 AND total = amount + vat_amount AND vat_percent BETWEEN 0 AND 100)
);

CREATE TABLE einvoice_provider_attempts (
    id text NOT NULL,
    accommodation_id text NOT NULL,
    einvoice_id text,
    action text NOT NULL,
    mode text NOT NULL,
    status text NOT NULL,
    request jsonb NOT NULL DEFAULT '{}'::jsonb,
    response jsonb NOT NULL DEFAULT '{}'::jsonb,
    error_code text,
    error_message text,
    created_at timestamptz NOT NULL,
    CONSTRAINT einvoice_provider_attempts_pkey PRIMARY KEY (id),
    CONSTRAINT einvoice_provider_attempts_invoice_fk FOREIGN KEY (einvoice_id, accommodation_id)
        REFERENCES einvoices (id, accommodation_id) ON DELETE CASCADE,
    CONSTRAINT einvoice_provider_attempts_accommodation_fk FOREIGN KEY (accommodation_id) REFERENCES accommodations (id) ON DELETE RESTRICT,
    CONSTRAINT einvoice_provider_attempts_action_check CHECK (action IN ('TOKEN','TEMPLATES','PREVIEW','ISSUE','STATUS','PUBLISH_VIEW','RECONCILE','CONNECTION_TEST')),
    CONSTRAINT einvoice_provider_attempts_mode_check CHECK (mode IN ('SANDBOX','PRODUCTION')),
    CONSTRAINT einvoice_provider_attempts_status_check CHECK (status IN ('SUCCEEDED','FAILED'))
);
CREATE INDEX einvoice_provider_attempts_invoice ON einvoice_provider_attempts (einvoice_id, created_at);

-- ---------------------------------------------------------------- authorization catalog
INSERT INTO authorization_permissions(code, domain_code, name, staff_assignable, created_at, updated_at) VALUES
 ('guest.guest.read', 'guest', 'View guest profiles', true, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP),
 ('guest.guest.create', 'guest', 'Create guest profile', true, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP),
 ('guest.guest.update', 'guest', 'Update guest profile', true, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP),
 ('guest.identity.read', 'guest', 'View decrypted identity documents', true, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP),
 ('guest.checkin_group.read', 'guest', 'Look up guest pre-check-in groups', true, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP),
 ('pricing.rate.read', 'pricing', 'View room type rates', true, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP),
 ('pricing.rate.update', 'pricing', 'Update room type rates', true, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP),
 ('pricing.season.read', 'pricing', 'View seasonal prices', true, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP),
 ('pricing.season.create', 'pricing', 'Create seasonal price', true, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP),
 ('pricing.season.update', 'pricing', 'Update seasonal price', true, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP),
 ('pricing.season.delete', 'pricing', 'Delete seasonal price', true, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP),
 ('pricing.voucher.read', 'pricing', 'View vouchers', true, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP),
 ('pricing.voucher.create', 'pricing', 'Create voucher', true, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP),
 ('pricing.voucher.update', 'pricing', 'Update voucher', true, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP),
 ('booking.booking.read', 'booking', 'View bookings', true, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP),
 ('booking.booking.create', 'booking', 'Create booking', true, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP),
 ('booking.booking.update', 'booking', 'Update booking', true, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP),
 ('booking.booking.cancel', 'booking', 'Cancel booking', true, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP),
 ('booking.stay.check_in', 'booking', 'Check guests in', true, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP),
 ('booking.stay.check_out', 'booking', 'Check guests out', true, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP),
 ('billing.folio.read', 'billing', 'View folios', true, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP),
 ('billing.folio.adjust', 'billing', 'Adjust folio', true, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP),
 ('billing.payment.create', 'billing', 'Record payment', true, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP),
 ('billing.payment.refund', 'billing', 'Refund overpayment', true, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP),
 ('finance.cash_shift.read', 'finance', 'View cash shifts', true, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP),
 ('finance.cash_shift.open', 'finance', 'Open cash shift', true, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP),
 ('finance.cash_shift.close', 'finance', 'Close cash shift', true, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP),
 ('finance.cash_entry.read', 'finance', 'View cash book', true, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP),
 ('finance.cash_entry.create', 'finance', 'Record cash entry', true, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP),
 ('finance.cash_entry.void', 'finance', 'Void cash entry', true, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP),
 ('finance.debt.read', 'finance', 'View debts', true, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP),
 ('finance.debt.create', 'finance', 'Create debt', true, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP),
 ('finance.debt.update', 'finance', 'Update or void debt', true, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP),
 ('finance.debt.settle', 'finance', 'Settle debt', true, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP),
 ('inventory.supplier.read', 'inventory', 'View suppliers', true, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP),
 ('inventory.supplier.manage', 'inventory', 'Manage suppliers', true, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP),
 ('inventory.item.read', 'inventory', 'View catalog items', true, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP),
 ('inventory.item.manage', 'inventory', 'Manage catalog items', true, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP),
 ('inventory.document.read', 'inventory', 'View stock documents', true, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP),
 ('inventory.document.create', 'inventory', 'Draft stock document', true, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP),
 ('inventory.document.post', 'inventory', 'Post stock document', true, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP),
 ('inventory.document.void', 'inventory', 'Void stock document', true, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP),
 ('inventory.service_order.read', 'inventory', 'View service orders', true, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP),
 ('inventory.service_order.create', 'inventory', 'Create service order', true, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP),
 ('inventory.service_order.update', 'inventory', 'Update service order', true, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP),
 ('einvoice.invoice.read', 'einvoice', 'View e-invoices', true, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP),
 ('einvoice.invoice.create', 'einvoice', 'Create e-invoice draft', true, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP),
 ('einvoice.invoice.update', 'einvoice', 'Edit, export or delete e-invoice draft', true, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP),
 ('einvoice.invoice.issue', 'einvoice', 'Issue e-invoice', true, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP),
 ('einvoice.invoice.cancel', 'einvoice', 'Cancel e-invoice', true, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP),
 ('einvoice.provider.manage', 'einvoice', 'Configure e-invoice provider', true, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP),
 ('reporting.dashboard.read', 'reporting', 'View dashboard', true, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP),
 ('reporting.report.read', 'reporting', 'View reports', true, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP),
 ('reporting.report.export', 'reporting', 'Export reports', true, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP),
 ('reporting.night_audit.read', 'reporting', 'View night audit', true, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP);

-- Accountant and storekeeper open a work shift like other employees (attendance), never join task pools.
INSERT INTO authorization_role_templates(code, name, created_at, updated_at) VALUES
 ('accountant', 'Accountant', CURRENT_TIMESTAMP, CURRENT_TIMESTAMP),
 ('storekeeper', 'Storekeeper', CURRENT_TIMESTAMP, CURRENT_TIMESTAMP);

-- Common catalog every employee role holds since V0_0_0: operational reads and internal communication.
-- Money and guest-data reads of 0.1.0 are deliberately not part of it; each role receives them explicitly below.
INSERT INTO authorization_role_template_permissions(role_code, permission_code)
SELECT r.code, p.code FROM authorization_role_templates r CROSS JOIN authorization_permissions p
WHERE r.code IN ('accountant', 'storekeeper')
  AND p.is_active AND p.staff_assignable
  AND (p.code IN ('communication.message.edit', 'communication.message.send', 'communication.voice.use')
       OR (p.code LIKE '%.read' AND p.domain_code IN ('authorization','communication','configuration','property','reservation','staff')));

INSERT INTO authorization_role_template_permissions(role_code, permission_code)
SELECT m.role_code, m.permission_code FROM (VALUES
 ('receptionist','guest.guest.read'), ('receptionist','guest.guest.create'), ('receptionist','guest.guest.update'),
 ('receptionist','guest.identity.read'), ('receptionist','guest.checkin_group.read'),
 ('receptionist','pricing.rate.read'), ('receptionist','pricing.season.read'), ('receptionist','pricing.voucher.read'),
 ('receptionist','booking.booking.read'), ('receptionist','booking.booking.create'), ('receptionist','booking.booking.update'),
 ('receptionist','booking.booking.cancel'), ('receptionist','booking.stay.check_in'), ('receptionist','booking.stay.check_out'),
 ('receptionist','billing.folio.read'), ('receptionist','billing.folio.adjust'), ('receptionist','billing.payment.create'),
 ('receptionist','finance.cash_shift.read'), ('receptionist','finance.cash_shift.open'), ('receptionist','finance.cash_shift.close'),
 ('receptionist','finance.cash_entry.read'), ('receptionist','finance.cash_entry.create'), ('receptionist','finance.debt.read'),
 ('receptionist','inventory.item.read'), ('receptionist','inventory.service_order.read'),
 ('receptionist','inventory.service_order.create'), ('receptionist','inventory.service_order.update'),
 ('receptionist','einvoice.invoice.read'),
 ('receptionist','reporting.dashboard.read'), ('receptionist','reporting.report.read'),
 ('housekeeper','booking.booking.read'),
 ('accountant','guest.guest.read'),
 ('accountant','pricing.rate.read'), ('accountant','pricing.season.read'), ('accountant','pricing.voucher.read'),
 ('accountant','booking.booking.read'),
 ('accountant','billing.folio.read'), ('accountant','billing.payment.create'), ('accountant','billing.payment.refund'),
 ('accountant','finance.cash_shift.read'), ('accountant','finance.cash_entry.read'), ('accountant','finance.cash_entry.create'),
 ('accountant','finance.cash_entry.void'), ('accountant','finance.debt.read'), ('accountant','finance.debt.create'),
 ('accountant','finance.debt.update'), ('accountant','finance.debt.settle'),
 ('accountant','inventory.supplier.read'), ('accountant','inventory.item.read'), ('accountant','inventory.document.read'),
 ('accountant','inventory.service_order.read'), ('accountant','inventory.service_order.create'),
 ('accountant','inventory.service_order.update'),
 ('accountant','einvoice.invoice.read'), ('accountant','einvoice.invoice.create'), ('accountant','einvoice.invoice.update'),
 ('accountant','einvoice.invoice.issue'), ('accountant','einvoice.invoice.cancel'),
 ('accountant','reporting.dashboard.read'), ('accountant','reporting.report.read'), ('accountant','reporting.report.export'),
 ('accountant','reporting.night_audit.read'),
 ('storekeeper','finance.debt.read'),
 ('storekeeper','inventory.supplier.read'), ('storekeeper','inventory.supplier.manage'), ('storekeeper','inventory.item.read'),
 ('storekeeper','inventory.item.manage'), ('storekeeper','inventory.document.read'), ('storekeeper','inventory.document.create'),
 ('storekeeper','inventory.document.post'), ('storekeeper','inventory.document.void'), ('storekeeper','inventory.service_order.read'),
 ('storekeeper','inventory.service_order.create'), ('storekeeper','inventory.service_order.update')
) AS m(role_code, permission_code);

-- A manager runs the accommodation for the Owner: the template holds every permission staff can hold.
-- Existing staff memberships are not widened; new grants come from applying a template.
INSERT INTO authorization_role_template_permissions(role_code, permission_code)
SELECT 'manager', p.code FROM authorization_permissions p
WHERE p.is_active AND p.staff_assignable
ON CONFLICT DO NOTHING;

-- Fill missing operational statuses without replacing custom labels, IDs or inactive rows.
INSERT INTO room_statuses
    (id, accommodation_id, code, name, description, sort_order, is_active, created_at, updated_at)
SELECT gen_random_uuid()::text, a.id, s.code, s.name, NULL, s.sort_order, true, now(), now()
FROM accommodations a
CROSS JOIN (VALUES
    ('READY', 'Sẵn sàng', 0),
    ('OCCUPIED', 'Đang ở', 1),
    ('DIRTY', 'Chưa dọn', 2),
    ('MAINTENANCE', 'Bảo trì', 3)
) AS s(code, name, sort_order)
WHERE NOT EXISTS (
    SELECT 1 FROM room_statuses existing
    WHERE existing.accommodation_id = a.id AND existing.code = s.code
)
ON CONFLICT (accommodation_id, code) DO NOTHING;

-- Guest access now uses the reservation credential; obsolete opaque links are retired.
DROP TABLE reservation_guest_links;

-- Keep legacy preferences readable; new PWA declarations use the hotel's actual room type.
ALTER TABLE guest_checkin_groups ALTER COLUMN room_preference DROP NOT NULL;
ALTER TABLE guest_checkin_groups ADD COLUMN preferred_room_type_id text;
ALTER TABLE guest_checkin_groups ADD COLUMN preferred_room_type_name text;
ALTER TABLE guest_checkin_groups ADD CONSTRAINT guest_checkin_groups_preference_pair_check
    CHECK ((preferred_room_type_id IS NULL) = (preferred_room_type_name IS NULL));
