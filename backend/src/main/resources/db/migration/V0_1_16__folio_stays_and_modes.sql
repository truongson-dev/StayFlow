-- 0.1.16 folio stays and payment modes (folio round 2). A folio is the set of stays it covers; a money event looks up the stay
-- and its kind of money and writes on the folio that covers them. Every folio on production covers one room, so the backfill
-- below leaves each one covering that room for both kinds of money, which behaves exactly as before.

-- Splitting one folio between rooms by hand leaves: separate payment now means separate folios.
DROP TABLE folio_charge_allocations;
DROP TABLE folio_payment_allocations;
DROP TRIGGER folio_charge_source_conservation ON folio_charges;
DROP TRIGGER folio_payment_source_conservation ON payments;
DROP TRIGGER folio_charge_source_allocation_lock ON folio_charges;
DROP TRIGGER folio_payment_source_allocation_lock ON payments;
DROP FUNCTION billing_verify_charge_allocation();
DROP FUNCTION billing_verify_payment_allocation();
DROP FUNCTION billing_lock_allocation_account();
ALTER TABLE folio_charges DROP CONSTRAINT folio_charges_settlement_uq;
ALTER TABLE payments DROP CONSTRAINT payments_settlement_uq;
ALTER TABLE folios DROP COLUMN allocation_version;

-- A booking may hold several folios once it is cut at the first room check-in.
ALTER TABLE folios DROP CONSTRAINT folios_u1;
CREATE INDEX folios_booking ON folios (accommodation_id, booking_id);
-- A folio emptied by a reversed check-in stays for its transfer rows but no longer counts as one of the booking's folios.
ALTER TABLE folios
    ADD COLUMN merged_into_folio_id text,
    ADD CONSTRAINT folios_merged_into_fk FOREIGN KEY (merged_into_folio_id, booking_id, accommodation_id)
        REFERENCES folios (id, booking_id, accommodation_id) ON DELETE RESTRICT;

-- One invoice per folio, whichever rooms it covers. Issued invoices keep their folio link and amounts.
ALTER TABLE einvoices DROP CONSTRAINT einvoices_settlement_scope_fk;
ALTER TABLE einvoices DROP CONSTRAINT einvoices_settlement_requires_folio;
DROP INDEX einvoices_shared_folio_active;
DROP INDEX einvoices_reservation_scope_active;
ALTER TABLE einvoices DROP COLUMN settlement_reservation_id;
CREATE UNIQUE INDEX einvoices_folio_active ON einvoices (folio_id) WHERE folio_id IS NOT NULL AND status <> 'CANCELLED';

DELETE FROM reservation_invoice_jobs j
USING reservation_invoice_jobs kept
WHERE kept.accommodation_id = j.accommodation_id AND kept.folio_id = j.folio_id AND kept.settlement_key < j.settlement_key;
ALTER TABLE reservation_invoice_jobs DROP COLUMN settlement_reservation_id;
ALTER TABLE reservation_invoice_jobs DROP COLUMN settlement_key;
ALTER TABLE reservation_invoice_jobs ADD PRIMARY KEY (accommodation_id, folio_id);
CREATE INDEX reservation_invoice_jobs_due_idx ON reservation_invoice_jobs (next_attempt_at, folio_id);

-- A stay is covered once per kind of money: STAY (room, early and late surcharge, room discount, money kept on cancel) and
-- SERVICE (services and extras). Only "Trả chung - lưu trú" puts the two on different folios. A booking's folio covers all of
-- its rooms from the start, and a line's own room is covered wherever the line sits.
ALTER TABLE folios DROP CONSTRAINT folios_primary_member_fk;
ALTER TABLE folio_reservations
    DROP COLUMN settlement_mode,
    DROP CONSTRAINT folio_reservations_pkey,
    DROP CONSTRAINT folio_reservations_reservation_id_accommodation_id_key,
    ADD COLUMN money_kind text NOT NULL DEFAULT 'STAY' CHECK (money_kind IN ('STAY', 'SERVICE'));
ALTER TABLE folio_reservations ALTER COLUMN money_kind DROP DEFAULT;
INSERT INTO folio_reservations (accommodation_id, folio_id, reservation_id, money_kind)
SELECT accommodation_id, folio_id, reservation_id, 'SERVICE' FROM folio_reservations;
INSERT INTO folio_reservations (accommodation_id, folio_id, reservation_id, money_kind)
SELECT f.accommodation_id, f.id, r.id, kind.name
FROM folios f
JOIN reservations r ON r.accommodation_id = f.accommodation_id AND r.booking_id = f.booking_id
CROSS JOIN (VALUES ('STAY'), ('SERVICE')) AS kind(name)
WHERE NOT EXISTS (
    SELECT 1 FROM folio_reservations m
    WHERE m.accommodation_id = f.accommodation_id AND m.reservation_id = r.id AND m.money_kind = kind.name
);
INSERT INTO folio_reservations (accommodation_id, folio_id, reservation_id, money_kind)
SELECT DISTINCT c.accommodation_id, c.folio_id, c.origin_reservation_id, kind.name
FROM folio_charges c
CROSS JOIN (VALUES ('STAY'), ('SERVICE')) AS kind(name)
WHERE NOT EXISTS (
    SELECT 1 FROM folio_reservations m
    WHERE m.accommodation_id = c.accommodation_id AND m.reservation_id = c.origin_reservation_id AND m.money_kind = kind.name
);
ALTER TABLE folio_reservations
    ADD PRIMARY KEY (folio_id, reservation_id, money_kind, accommodation_id),
    ADD CONSTRAINT folio_reservations_one_folio UNIQUE (reservation_id, money_kind, accommodation_id);

-- The database holds every line to the folio that covers its room and kind. A manual line (ADJUSTMENT) takes the kind of the
-- folio it is posted on. The check runs at commit, because a cut moves the cover and its lines in one transaction.
ALTER TABLE folio_charges ADD COLUMN money_kind text;
UPDATE folio_charges SET money_kind = CASE WHEN type IN ('SERVICE', 'EXTRA') THEN 'SERVICE' ELSE 'STAY' END;
ALTER TABLE folio_charges
    ALTER COLUMN money_kind SET NOT NULL,
    ADD CONSTRAINT folio_charges_money_kind_check CHECK (
        type = 'ADJUSTMENT' OR money_kind = CASE WHEN type IN ('SERVICE', 'EXTRA') THEN 'SERVICE' ELSE 'STAY' END),
    ADD CONSTRAINT folio_charges_covered_fk FOREIGN KEY (folio_id, origin_reservation_id, money_kind, accommodation_id)
        REFERENCES folio_reservations (folio_id, reservation_id, money_kind, accommodation_id)
        ON DELETE RESTRICT DEFERRABLE INITIALLY DEFERRED;

-- A moved service line takes its revenue entries along; the amounts and posting dates of those entries never change.
DO $$
DECLARE
    constraint_name text;
BEGIN
    SELECT conname INTO STRICT constraint_name FROM pg_constraint
    WHERE conrelid = 'billing_service_revenue_entries'::regclass AND confrelid = 'folio_charges'::regclass;
    EXECUTE format('ALTER TABLE billing_service_revenue_entries DROP CONSTRAINT %I', constraint_name);
END
$$;
ALTER TABLE billing_service_revenue_entries ADD CONSTRAINT service_revenue_charge_fk
    FOREIGN KEY (charge_id, folio_id, accommodation_id)
    REFERENCES folio_charges (id, folio_id, accommodation_id) ON DELETE RESTRICT ON UPDATE CASCADE;

-- Money moved between two folios of one booking: never a new payment, so the cash book, shifts, reports and DiFlow do not see
-- it. A row is never changed; a cut undone by a reversed check-in writes the opposite row. A refund may now sit on the folio
-- the money moved to, so its source only has to belong to the same hotel.
ALTER TABLE payments DROP CONSTRAINT payments_refund_source_fk;
ALTER TABLE payments ADD CONSTRAINT payments_refund_source_fk FOREIGN KEY (source_payment_id, accommodation_id)
    REFERENCES payments (id, accommodation_id) ON DELETE RESTRICT;
CREATE TABLE folio_transfers (
    id text PRIMARY KEY,
    accommodation_id text NOT NULL,
    booking_id text NOT NULL,
    payment_id text NOT NULL,
    from_folio_id text NOT NULL,
    to_folio_id text NOT NULL,
    amount bigint NOT NULL CHECK (amount > 0),
    created_at timestamptz NOT NULL,
    CHECK (from_folio_id <> to_folio_id),
    FOREIGN KEY (payment_id, accommodation_id) REFERENCES payments (id, accommodation_id) ON DELETE RESTRICT,
    FOREIGN KEY (from_folio_id, booking_id, accommodation_id) REFERENCES folios (id, booking_id, accommodation_id) ON DELETE RESTRICT,
    FOREIGN KEY (to_folio_id, booking_id, accommodation_id) REFERENCES folios (id, booking_id, accommodation_id) ON DELETE RESTRICT
);
CREATE INDEX folio_transfers_from ON folio_transfers (accommodation_id, from_folio_id);
CREATE INDEX folio_transfers_to ON folio_transfers (accommodation_id, to_folio_id);
CREATE FUNCTION billing_keep_folio_transfer() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
    RAISE EXCEPTION 'A folio transfer is never changed' USING ERRCODE = '23514';
END;
$$;
CREATE TRIGGER folio_transfers_immutable BEFORE UPDATE OR DELETE ON folio_transfers
    FOR EACH ROW EXECUTE FUNCTION billing_keep_folio_transfer();

-- The group's payment shape locks at its first room check-in. Only the lock is stored: the mode is read back from the folios.
ALTER TABLE bookings ADD COLUMN folio_locked_at timestamptz;
UPDATE bookings SET folio_locked_at = checked_in_at WHERE checked_in_at IS NOT NULL;

-- The mode a group declared in the PWA, read at check-in. A declaration from before this release has none.
ALTER TABLE guest_checkin_groups ADD COLUMN payment_mode text
    CHECK (payment_mode IN ('SHARED_ALL', 'SEPARATE', 'SHARED_STAY'));

-- A hotel can turn the deposit suggestion off; every hotel keeps it on until it does.
UPDATE business_policies SET value = value || '{"enabled": true}'::jsonb WHERE key = 'booking.deposit';
