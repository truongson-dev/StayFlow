-- Owner participation in internal chat and voice; preserve distinct Owner/Staff identities.
ALTER TABLE communication_messages ADD COLUMN sender_owner_id text REFERENCES accommodation_owner(id) ON DELETE RESTRICT;
ALTER TABLE communication_messages DROP CONSTRAINT communication_messages_check_1;
ALTER TABLE communication_messages ADD CONSTRAINT communication_messages_check_1
    CHECK (num_nonnulls(sender_staff_id, sender_reservation_id, sender_owner_id) = 1);
ALTER TABLE voice_sessions ALTER COLUMN staff_id DROP NOT NULL;
ALTER TABLE voice_sessions ADD COLUMN owner_id text REFERENCES accommodation_owner(id) ON DELETE RESTRICT;
ALTER TABLE voice_sessions ADD CONSTRAINT voice_sessions_participant_check
    CHECK (num_nonnulls(staff_id, owner_id) = 1);
CREATE UNIQUE INDEX voice_sessions_active_owner ON voice_sessions(owner_id, channel_id)
    WHERE left_at IS NULL AND owner_id IS NOT NULL;

-- Explicit verification scopes: cooldown/replacement are independent from the mutable action digest.
ALTER TABLE auth_challenges
    ADD COLUMN scope_operation text NOT NULL DEFAULT 'account',
    ADD COLUMN scope_target_id text NOT NULL DEFAULT '';
-- Historical action digests cannot reveal a stable business target. Retire pending action proofs rather than
-- guessing their scope; keep their rows and preserve sign-in/recovery challenges and sessions unchanged.
UPDATE auth_challenges
SET scope_operation = 'legacy.action', scope_target_id = id,
    invalidated_at = CASE WHEN consumed_at IS NULL AND invalidated_at IS NULL
        THEN GREATEST(CURRENT_TIMESTAMP, created_at) ELSE invalidated_at END,
    updated_at = GREATEST(updated_at, CURRENT_TIMESTAMP, created_at)
WHERE purpose = 'ACTION_VERIFICATION';
ALTER TABLE auth_challenges ADD CONSTRAINT auth_challenges_verification_scope_check CHECK (
    (purpose <> 'ACTION_VERIFICATION' AND scope_operation = 'account' AND scope_target_id = '') OR
    (purpose = 'ACTION_VERIFICATION' AND scope_operation <> 'account'
        AND scope_operation ~ '^[a-z][a-z0-9._-]{0,159}$'
        AND length(scope_target_id) BETWEEN 1 AND 512 AND btrim(scope_target_id) <> '')
);
CREATE INDEX auth_challenges_scope_latest ON auth_challenges
    (subject_type, subject_id, purpose, scope_operation, scope_target_id, created_at DESC, id DESC);
COMMENT ON COLUMN auth_challenges.scope_operation IS 'Stable namespaced action or account scope; never derived from payload/credential digest';
COMMENT ON COLUMN auth_challenges.scope_target_id IS 'Stable business target for action scopes; empty for account flows';


-- Reservation settlement: a walk-in has no booking; a group may share its folio.
-- Existing folio/payment/charge IDs and all monetary values remain unchanged.
ALTER TABLE folios
    ALTER COLUMN booking_id DROP NOT NULL,
    ADD COLUMN primary_reservation_id text,
    ADD COLUMN allocation_version bigint NOT NULL DEFAULT 0 CHECK (allocation_version >= 0),
    ADD CONSTRAINT folios_reservation_fk FOREIGN KEY (primary_reservation_id, accommodation_id)
        REFERENCES reservations (id, accommodation_id) ON DELETE RESTRICT,
    ADD CONSTRAINT folios_owner_check CHECK (booking_id IS NOT NULL OR primary_reservation_id IS NOT NULL);

CREATE TABLE folio_reservations (
    accommodation_id text NOT NULL,
    folio_id text NOT NULL,
    reservation_id text NOT NULL,
    settlement_mode text NOT NULL DEFAULT 'SHARED',
    PRIMARY KEY (folio_id, reservation_id, accommodation_id),
    UNIQUE (reservation_id, accommodation_id),
    FOREIGN KEY (folio_id, accommodation_id) REFERENCES folios (id, accommodation_id) ON DELETE RESTRICT,
    FOREIGN KEY (reservation_id, accommodation_id) REFERENCES reservations (id, accommodation_id) ON DELETE RESTRICT,
    CHECK (settlement_mode IN ('SHARED', 'SEPARATE'))
);
-- The booking's pending reservation rows already have stable IDs. Do not guess receipt allocations.
INSERT INTO folio_reservations (accommodation_id, folio_id, reservation_id)
SELECT f.accommodation_id, f.id, r.id FROM folios f
JOIN reservations r ON r.accommodation_id = f.accommodation_id AND r.booking_id = f.booking_id;

ALTER TABLE folios ADD CONSTRAINT folios_primary_member_fk
    FOREIGN KEY (id, primary_reservation_id, accommodation_id)
    REFERENCES folio_reservations (folio_id, reservation_id, accommodation_id)
    DEFERRABLE INITIALLY DEFERRED;
ALTER TABLE folio_charges ADD CONSTRAINT folio_charges_settlement_uq UNIQUE (id, folio_id, accommodation_id);
ALTER TABLE payments ADD CONSTRAINT payments_settlement_uq UNIQUE (id, folio_id, accommodation_id);

CREATE TABLE folio_charge_allocations (
    accommodation_id text NOT NULL,
    folio_id text NOT NULL,
    charge_id text NOT NULL,
    reservation_id text NOT NULL,
    amount bigint NOT NULL,
    vat_amount bigint NOT NULL,
    PRIMARY KEY (charge_id, reservation_id, accommodation_id),
    FOREIGN KEY (charge_id, folio_id, accommodation_id)
        REFERENCES folio_charges (id, folio_id, accommodation_id) ON DELETE CASCADE,
    FOREIGN KEY (folio_id, reservation_id, accommodation_id)
        REFERENCES folio_reservations (folio_id, reservation_id, accommodation_id) ON DELETE RESTRICT
);
CREATE INDEX folio_charge_allocations_account ON folio_charge_allocations (accommodation_id, folio_id);
CREATE TABLE folio_payment_allocations (
    accommodation_id text NOT NULL,
    folio_id text NOT NULL,
    payment_id text NOT NULL,
    reservation_id text NOT NULL,
    amount bigint NOT NULL CHECK (amount > 0),
    PRIMARY KEY (payment_id, reservation_id, accommodation_id),
    FOREIGN KEY (payment_id, folio_id, accommodation_id)
        REFERENCES payments (id, folio_id, accommodation_id) ON DELETE RESTRICT,
    FOREIGN KEY (folio_id, reservation_id, accommodation_id)
        REFERENCES folio_reservations (folio_id, reservation_id, accommodation_id) ON DELETE RESTRICT
);
CREATE INDEX folio_payment_allocations_account ON folio_payment_allocations (accommodation_id, folio_id);

-- Native standalone identities can belong to a stay without a pre-arrival booking.
-- Tenant isolation remains enforced by a direct composite reservation foreign key.
ALTER TABLE guest_common
    DROP CONSTRAINT guest_common_reservation_booking_check,
    ADD CONSTRAINT guest_common_stay_fk FOREIGN KEY (reservation_id, accommodation_id)
        REFERENCES reservations (id, accommodation_id) ON DELETE RESTRICT;


-- Reception replay survives lost responses and process restarts without storing a guest token.
CREATE TABLE reservation_reception_requests (
    accommodation_id text NOT NULL,
    actor_type text NOT NULL,
    actor_id text NOT NULL,
    idempotency_key text NOT NULL CHECK (length(idempotency_key) BETWEEN 1 AND 200),
    request_fingerprint text NOT NULL,
    reservation_id text NOT NULL,
    PRIMARY KEY (accommodation_id, actor_type, actor_id, idempotency_key),
    FOREIGN KEY (reservation_id, accommodation_id) REFERENCES reservations (id, accommodation_id) ON DELETE RESTRICT
);


-- Serialize allocation plans before their foreign-key checks. Independent SQL writers cannot overspend a source.
CREATE FUNCTION billing_lock_allocation_account() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
    PERFORM 1 FROM folios WHERE id = COALESCE(NEW.folio_id, OLD.folio_id)
        AND accommodation_id = COALESCE(NEW.accommodation_id, OLD.accommodation_id) FOR NO KEY UPDATE;
    IF TG_OP = 'DELETE' THEN RETURN OLD; END IF;
    RETURN NEW;
END;
$$;
CREATE TRIGGER folio_charge_allocation_lock BEFORE INSERT OR UPDATE OR DELETE ON folio_charge_allocations
    FOR EACH ROW EXECUTE FUNCTION billing_lock_allocation_account();
CREATE TRIGGER folio_payment_allocation_lock BEFORE INSERT OR UPDATE OR DELETE ON folio_payment_allocations
    FOR EACH ROW EXECUTE FUNCTION billing_lock_allocation_account();

-- Deferred checks allow a quoted source and its allocations to be revised atomically, never inconsistently at commit.
CREATE FUNCTION billing_verify_charge_allocation() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE
    source_id text;
    source_scope text;
    base numeric;
    tax numeric;
    allocated numeric;
    allocated_tax numeric;
    wrong_sign boolean;
BEGIN
    source_scope := NEW.accommodation_id;
    IF TG_TABLE_NAME = 'folio_charges' THEN source_id := NEW.id;
    ELSE source_id := NEW.charge_id; END IF;
    SELECT amount, vat_amount INTO base, tax FROM folio_charges WHERE id = source_id AND accommodation_id = source_scope;
    IF NOT FOUND THEN RETURN NULL; END IF;
    SELECT COALESCE(sum(amount), 0), COALESCE(sum(vat_amount), 0), COALESCE(bool_or(
        (base >= 0 AND amount < 0) OR (base < 0 AND amount > 0) OR
        (tax >= 0 AND vat_amount < 0) OR (tax < 0 AND vat_amount > 0)), false)
    INTO allocated, allocated_tax, wrong_sign FROM folio_charge_allocations
    WHERE charge_id = source_id AND accommodation_id = source_scope;
    IF wrong_sign OR (base >= 0 AND allocated > base) OR (base < 0 AND allocated < base)
        OR (tax >= 0 AND allocated_tax > tax) OR (tax < 0 AND allocated_tax < tax) THEN
        RAISE EXCEPTION 'Charge allocations exceed their source or change its sign' USING ERRCODE = '23514';
    END IF;
    RETURN NULL;
END;
$$;
CREATE CONSTRAINT TRIGGER folio_charge_allocation_conservation AFTER INSERT OR UPDATE ON folio_charge_allocations
    DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION billing_verify_charge_allocation();
CREATE CONSTRAINT TRIGGER folio_charge_source_conservation AFTER UPDATE ON folio_charges
    DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION billing_verify_charge_allocation();

CREATE FUNCTION billing_verify_payment_allocation() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE
    source_id text;
    source_scope text;
    original numeric;
    allocated numeric;
BEGIN
    source_scope := NEW.accommodation_id;
    IF TG_TABLE_NAME = 'payments' THEN source_id := NEW.id;
    ELSE source_id := NEW.payment_id; END IF;
    SELECT amount INTO original FROM payments WHERE id = source_id AND accommodation_id = source_scope;
    IF NOT FOUND THEN RETURN NULL; END IF;
    SELECT COALESCE(sum(amount), 0) INTO allocated FROM folio_payment_allocations
        WHERE payment_id = source_id AND accommodation_id = source_scope;
    IF allocated > original THEN
        RAISE EXCEPTION 'Payment allocations exceed the original receipt' USING ERRCODE = '23514';
    END IF;
    RETURN NULL;
END;
$$;
CREATE CONSTRAINT TRIGGER folio_payment_allocation_conservation AFTER INSERT OR UPDATE ON folio_payment_allocations
    DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION billing_verify_payment_allocation();
CREATE CONSTRAINT TRIGGER folio_payment_source_conservation AFTER UPDATE ON payments
    DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION billing_verify_payment_allocation();


-- In-house services belong to a reservation, including walk-ins with no booking. Retain the legacy composite FK
-- for booked orders and add a direct tenant FK so nullable booking provenance cannot bypass stay ownership.
ALTER TABLE service_orders
    DROP CONSTRAINT service_orders_party_check,
    DROP CONSTRAINT service_orders_guest_check,
    ADD CONSTRAINT service_orders_party_check CHECK (booking_id IS NOT NULL OR reservation_id IS NOT NULL OR customer_name IS NOT NULL),
    ADD CONSTRAINT service_orders_guest_check CHECK (
        (task_id IS NULL AND settlement IS NULL) OR (reservation_id IS NOT NULL AND task_id IS NOT NULL AND settlement IS NOT NULL)),
    ADD CONSTRAINT service_orders_stay_tenant_fk FOREIGN KEY (reservation_id, accommodation_id)
        REFERENCES reservations (id, accommodation_id) ON DELETE RESTRICT;

-- A reservation order uses its folio, never a second point-of-sale payment on the inventory header.
ALTER TABLE service_orders ADD CONSTRAINT service_orders_stay_payment_check
    CHECK (reservation_id IS NULL OR (payment_method IS NULL AND cash_entry_id IS NULL));


-- Durable per-reservation checkout; original accepted price is retained for explicit cancellation.
CREATE TABLE reservation_checkout_intents (
    accommodation_id text NOT NULL,
    reservation_id text NOT NULL,
    requested_at timestamptz NOT NULL,
    trigger_source text NOT NULL CHECK (trigger_source IN ('GUEST','RECEPTION')),
    inspection_required boolean NOT NULL,
    original_price jsonb NOT NULL CHECK (jsonb_typeof(original_price)='object'),
    inspection_task_id text,
    inspection_completed_at timestamptz,
    charges_recorded_at timestamptz,
    key_returned_at timestamptz,
    finalized_at timestamptz,
    cancelled_at timestamptz,
    PRIMARY KEY (accommodation_id,reservation_id),
    FOREIGN KEY (reservation_id,accommodation_id) REFERENCES reservations(id,accommodation_id),
    FOREIGN KEY (inspection_task_id,accommodation_id) REFERENCES requests(id,accommodation_id),
    CHECK (finalized_at IS NULL OR cancelled_at IS NULL)
);

-- Consumption/sales origin is immutable and independent of mutable payer allocations.
ALTER TABLE folio_charges ADD COLUMN origin_reservation_id text;
ALTER TABLE folio_charges ADD CONSTRAINT folio_charge_origin_tenant_fk
    FOREIGN KEY (origin_reservation_id,accommodation_id) REFERENCES reservations(id,accommodation_id) ON DELETE RESTRICT;
ALTER TABLE billing_service_revenue_entries ADD COLUMN origin_reservation_id text;
ALTER TABLE billing_service_revenue_entries ADD CONSTRAINT service_revenue_origin_tenant_fk
    FOREIGN KEY (origin_reservation_id,accommodation_id) REFERENCES reservations(id,accommodation_id) ON DELETE RESTRICT;
-- Only direct ROOM references prove historical room origin. Never infer origin from a payer allocation.
UPDATE folio_charges c SET origin_reservation_id=c.ref_id
WHERE c.type='ROOM' AND c.ref_type IN ('BOOKING_ROOM','RESERVATION')
    AND EXISTS (SELECT 1 FROM reservations r WHERE r.id=c.ref_id AND r.accommodation_id=c.accommodation_id);
CREATE FUNCTION billing_preserve_consumption_origin() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
    IF NEW.origin_reservation_id IS DISTINCT FROM OLD.origin_reservation_id THEN
        RAISE EXCEPTION 'Consumption origin is immutable' USING ERRCODE='23514';
    END IF;
    RETURN NEW;
END;
$$;
CREATE TRIGGER folio_charge_origin_immutable BEFORE UPDATE OF origin_reservation_id ON folio_charges
    FOR EACH ROW EXECUTE FUNCTION billing_preserve_consumption_origin();
CREATE TRIGGER service_revenue_origin_immutable BEFORE UPDATE OF origin_reservation_id ON billing_service_revenue_entries
    FOR EACH ROW EXECUTE FUNCTION billing_preserve_consumption_origin();

-- Reservation-owned invoicing: commercial booking remains optional provenance.
ALTER TABLE einvoices ADD COLUMN folio_id text;
ALTER TABLE einvoices ADD COLUMN settlement_reservation_id text;
ALTER TABLE einvoices ADD CONSTRAINT einvoices_folio_scope_fk
    FOREIGN KEY (folio_id, accommodation_id) REFERENCES folios (id, accommodation_id) ON DELETE RESTRICT;
ALTER TABLE einvoices ADD CONSTRAINT einvoices_settlement_scope_fk
    FOREIGN KEY (folio_id, settlement_reservation_id, accommodation_id)
    REFERENCES folio_reservations (folio_id, reservation_id, accommodation_id) ON DELETE RESTRICT;
ALTER TABLE einvoices ADD CONSTRAINT einvoices_settlement_requires_folio
    CHECK (settlement_reservation_id IS NULL OR folio_id IS NOT NULL);
-- Link only known accounts. Never rewrite any issued identity, amounts, VAT or provider state.
UPDATE einvoices e SET folio_id=f.id FROM folios f
WHERE e.booking_id=f.booking_id AND e.accommodation_id=f.accommodation_id;
DROP INDEX einvoices_booking_active;
CREATE UNIQUE INDEX einvoices_booking_active ON einvoices (booking_id)
    WHERE booking_id IS NOT NULL AND folio_id IS NULL AND status <> 'CANCELLED';
CREATE UNIQUE INDEX einvoices_shared_folio_active ON einvoices (folio_id)
    WHERE folio_id IS NOT NULL AND settlement_reservation_id IS NULL AND status <> 'CANCELLED';
CREATE UNIQUE INDEX einvoices_reservation_scope_active ON einvoices (folio_id, settlement_reservation_id)
    WHERE settlement_reservation_id IS NOT NULL AND status <> 'CANCELLED';

-- Separate durable queue for real financial scopes; old booking jobs remain replayable.
CREATE TABLE reservation_invoice_jobs (
    accommodation_id text NOT NULL,
    folio_id text NOT NULL,
    settlement_key text NOT NULL,
    settlement_reservation_id text,
    buyer_name text,
    vat_percent integer CHECK (vat_percent BETWEEN 0 AND 100),
    attempts integer NOT NULL DEFAULT 0 CHECK (attempts >= 0),
    next_attempt_at timestamptz NOT NULL,
    created_at timestamptz NOT NULL,
    PRIMARY KEY (accommodation_id, folio_id, settlement_key),
    FOREIGN KEY (folio_id, accommodation_id) REFERENCES folios (id, accommodation_id) ON DELETE RESTRICT,
    FOREIGN KEY (folio_id, settlement_reservation_id, accommodation_id)
        REFERENCES folio_reservations (folio_id, reservation_id, accommodation_id) ON DELETE RESTRICT,
    CHECK ((settlement_reservation_id IS NULL AND settlement_key='shared') OR
        (settlement_reservation_id IS NOT NULL AND settlement_key='reservation:' || settlement_reservation_id))
);
CREATE INDEX reservation_invoice_jobs_due_idx ON reservation_invoice_jobs (next_attempt_at, folio_id, settlement_key);

-- Keep optional invoice Booking provenance consistent with the actual financial account.
ALTER TABLE folios ADD CONSTRAINT folios_booking_provenance_uq
    UNIQUE (id, booking_id, accommodation_id);
ALTER TABLE einvoices ADD CONSTRAINT einvoices_folio_booking_provenance_fk
    FOREIGN KEY (folio_id, booking_id, accommodation_id)
    REFERENCES folios (id, booking_id, accommodation_id) MATCH SIMPLE ON DELETE RESTRICT;

-- Preserve Booking-owned admission observations; later extension/move cannot rewrite a closed night's deadline or room.
-- Pre-upgrade rows are a baseline observed now, not an invented reconstruction of their past.
CREATE TABLE reservation_stay_history (
    history_id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    accommodation_id text NOT NULL REFERENCES accommodations(id) ON DELETE RESTRICT,
    reservation_id text NOT NULL,
    effective_at timestamptz NOT NULL,
    observed_at timestamptz NOT NULL DEFAULT clock_timestamp(),
    source text NOT NULL CHECK (source IN ('OBSERVED','MIGRATION_BASELINE','DELETED')),
    booking_id text,
    code varchar(8),
    room_id text,
    room_type_id text,
    starts_at timestamptz,
    checked_in_at timestamptz,
    expires_at timestamptz NOT NULL,
    checked_out_at timestamptz,
    checkout_finalized_at timestamptz,
    status text NOT NULL CHECK (status IN ('PENDING','IN_HOUSE','CHECKED_OUT','CANCELLED','NO_SHOW')),
    CONSTRAINT reservation_stay_history_code_check CHECK (code IS NULL OR code ~ '^[A-Z0-9]{8}$')
);
CREATE INDEX reservation_stay_history_as_of ON reservation_stay_history
    (accommodation_id,reservation_id,effective_at DESC,history_id DESC);
COMMENT ON TABLE reservation_stay_history IS
    'Booking-owned immutable observed admission windows; no pre-baseline historical deadline or room is guessed. No FK to mutable/deletable reservation rows.';
INSERT INTO reservation_stay_history
    (accommodation_id,reservation_id,effective_at,source,booking_id,code,room_id,room_type_id,
     starts_at,checked_in_at,expires_at,checked_out_at,checkout_finalized_at,status)
SELECT accommodation_id,id,statement_timestamp(),'MIGRATION_BASELINE',booking_id,code,room_id,room_type_id,
       starts_at,checked_in_at,expires_at,checked_out_at,checkout_finalized_at,status
FROM reservations;

CREATE FUNCTION capture_reservation_stay_history() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE
    event_at timestamptz;
    previous_at timestamptz;
BEGIN
    IF TG_OP = 'UPDATE' AND ROW(OLD.id,OLD.accommodation_id) IS DISTINCT FROM ROW(NEW.id,NEW.accommodation_id) THEN
        RAISE EXCEPTION 'reservation identity and accommodation are immutable' USING ERRCODE='23514';
    END IF;
    IF TG_OP = 'UPDATE' AND
       ROW(OLD.booking_id,OLD.code,OLD.room_id,OLD.room_type_id,OLD.starts_at,OLD.checked_in_at,OLD.expires_at,
           OLD.checked_out_at,OLD.checkout_finalized_at,OLD.status) IS NOT DISTINCT FROM
       ROW(NEW.booking_id,NEW.code,NEW.room_id,NEW.room_type_id,NEW.starts_at,NEW.checked_in_at,NEW.expires_at,
           NEW.checked_out_at,NEW.checkout_finalized_at,NEW.status) THEN
        RETURN NEW;
    END IF;
    IF TG_OP = 'DELETE' THEN
        SELECT effective_at INTO previous_at FROM reservation_stay_history
            WHERE accommodation_id=OLD.accommodation_id AND reservation_id=OLD.id
            ORDER BY effective_at DESC,history_id DESC LIMIT 1;
        INSERT INTO reservation_stay_history
            (accommodation_id,reservation_id,effective_at,source,booking_id,code,room_id,room_type_id,
             starts_at,checked_in_at,expires_at,checked_out_at,checkout_finalized_at,status)
        VALUES (OLD.accommodation_id,OLD.id,GREATEST(clock_timestamp(),OLD.updated_at,previous_at),'DELETED',
                OLD.booking_id,OLD.code,OLD.room_id,OLD.room_type_id,OLD.starts_at,OLD.checked_in_at,
                OLD.expires_at,OLD.checked_out_at,OLD.checkout_finalized_at,'CANCELLED');
        RETURN OLD;
    END IF;
    SELECT effective_at INTO previous_at FROM reservation_stay_history
        WHERE accommodation_id=NEW.accommodation_id AND reservation_id=NEW.id
        ORDER BY effective_at DESC,history_id DESC LIMIT 1;
    -- Domain writers stamp updated_at with the shared application Clock. Sequence breaks same-clock ties.
    -- A backwards clock never reorders a committed observation ahead of earlier history.
    event_at := GREATEST(NEW.updated_at,previous_at);
    INSERT INTO reservation_stay_history
        (accommodation_id,reservation_id,effective_at,source,booking_id,code,room_id,room_type_id,
         starts_at,checked_in_at,expires_at,checked_out_at,checkout_finalized_at,status)
    VALUES (NEW.accommodation_id,NEW.id,event_at,'OBSERVED',NEW.booking_id,NEW.code,NEW.room_id,NEW.room_type_id,
            NEW.starts_at,NEW.checked_in_at,NEW.expires_at,NEW.checked_out_at,NEW.checkout_finalized_at,NEW.status);
    RETURN NEW;
END $$;
CREATE TRIGGER reservation_stay_history_capture AFTER INSERT OR UPDATE OR DELETE ON reservations
    FOR EACH ROW EXECUTE FUNCTION capture_reservation_stay_history();

CREATE FUNCTION reject_reservation_stay_history_rewrite() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
    RAISE EXCEPTION 'reservation stay history is immutable' USING ERRCODE='23514';
END $$;
CREATE TRIGGER reservation_stay_history_immutable BEFORE UPDATE OR DELETE ON reservation_stay_history
    FOR EACH ROW EXECUTE FUNCTION reject_reservation_stay_history_rewrite();


-- Source revisions serialize with allocation plans on the same account. Deferred checks alone would allow
-- concurrent SQL writers to observe the old source and old plan and each commit an inconsistent revision.
CREATE TRIGGER folio_charge_source_allocation_lock BEFORE UPDATE OF amount, vat_amount ON folio_charges
    FOR EACH ROW EXECUTE FUNCTION billing_lock_allocation_account();
CREATE TRIGGER folio_payment_source_allocation_lock BEFORE UPDATE OF amount ON payments
    FOR EACH ROW EXECUTE FUNCTION billing_lock_allocation_account();

-- Persist the receptionist's checkout fee decision independently of task completion.
ALTER TABLE reservation_checkout_intents
    ADD COLUMN review_note text,
    ADD COLUMN reviewed_at timestamptz,
    ADD COLUMN review_version bigint NOT NULL DEFAULT 0 CHECK (review_version >= 0),
    ADD CONSTRAINT reservation_checkout_review_consistent CHECK (
        (review_note IS NULL AND reviewed_at IS NULL AND review_version = 0) OR
        (review_note IS NOT NULL AND length(btrim(review_note)) BETWEEN 1 AND 500 AND reviewed_at IS NOT NULL AND review_version > 0)
    );
