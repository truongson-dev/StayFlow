-- P0: preserve request identity independently of mutable financial lines.
CREATE TABLE billing_adjustment_requests (
    accommodation_id text NOT NULL,
    idempotency_key varchar(200) NOT NULL,
    request_fingerprint varchar(64) NOT NULL,
    folio_id text NOT NULL,
    PRIMARY KEY (accommodation_id, idempotency_key),
    FOREIGN KEY (folio_id, accommodation_id) REFERENCES folios (id, accommodation_id) ON DELETE RESTRICT
);

CREATE TABLE finance_debt_creation_requests (
    accommodation_id text NOT NULL,
    idempotency_key varchar(200) NOT NULL,
    request_fingerprint varchar(64) NOT NULL,
    debt_id text NOT NULL,
    PRIMARY KEY (accommodation_id, idempotency_key),
    FOREIGN KEY (debt_id, accommodation_id) REFERENCES debts (id, accommodation_id) ON DELETE RESTRICT
);

-- P0: detect movements since the physical count, even when their net quantity is zero.
-- Existing drafts have no reliable count-time snapshot; require explicit recount, never guess.
ALTER TABLE inventory_document_lines
    ADD COLUMN stocktake_movement_count bigint,
    ADD CONSTRAINT inventory_lines_stocktake_count_check
        CHECK (stocktake_movement_count IS NULL OR stocktake_movement_count >= 0);

-- P1: an issued invoice number remains reserved even after cancellation.
-- Abort on existing duplicates; never silently renumber or remove accounting records.
CREATE UNIQUE INDEX einvoices_issued_identity ON einvoices (
    accommodation_id,
    (coalesce(nullif(btrim(seller_tax_code), ''), '')),
    (coalesce(nullif(btrim(template), ''), '')),
    (upper(btrim(serial))),
    (CASE WHEN btrim(invoice_no) ~ '^[0-9]+$'
        THEN coalesce(nullif(ltrim(btrim(invoice_no), '0'), ''), '0')
        ELSE btrim(invoice_no) END)
) WHERE invoice_no IS NOT NULL AND btrim(invoice_no) <> '';

-- P1: return explicitly selected collected receivables without rewriting settlements.
ALTER TABLE payments
    ADD COLUMN source_payment_id text,
    ADD CONSTRAINT payments_tenant_identity UNIQUE (id, accommodation_id),
    ADD CONSTRAINT payments_folio_identity UNIQUE (id, folio_id, accommodation_id),
    ADD CONSTRAINT payments_refund_source_fk FOREIGN KEY (source_payment_id, folio_id, accommodation_id)
        REFERENCES payments (id, folio_id, accommodation_id) ON DELETE RESTRICT;
ALTER TABLE payments DROP CONSTRAINT payments_backing_check;
ALTER TABLE payments ADD CONSTRAINT payments_backing_check CHECK (
    (source_payment_id IS NULL
        AND num_nonnulls(cash_entry_id, debt_id) = 1
        AND (debt_id IS NULL OR (cash_shift_id IS NULL AND method IN ('OTA_COLLECT','DIRECT_BILL')))
        AND (method <> 'DIRECT_BILL' OR debt_id IS NOT NULL))
    OR (source_payment_id IS NOT NULL AND source_payment_id <> id
        AND kind = 'REFUND' AND method IN ('CASH','BANK_TRANSFER')
        AND cash_entry_id IS NOT NULL AND debt_id IS NOT NULL)
);
ALTER TABLE debts DROP CONSTRAINT debts_amount_check;
ALTER TABLE debts ADD CONSTRAINT debts_amount_check CHECK (
    settled >= 0 AND settled <= total
    AND (total >= 1 OR (total = 0 AND settled = 0 AND status = 'VOID' AND source_type IS NOT DISTINCT FROM 'FOLIO_PAYMENT'))
);
CREATE TABLE debt_refunds (
    id text PRIMARY KEY,
    accommodation_id text NOT NULL,
    debt_id text NOT NULL,
    billing_payment_id text NOT NULL,
    amount bigint NOT NULL CHECK (amount > 0),
    method text NOT NULL CHECK (method IN ('CASH','BANK_TRANSFER')),
    cash_entry_id text NOT NULL,
    created_at timestamptz NOT NULL,
    CONSTRAINT debt_refunds_payment_unique UNIQUE (accommodation_id, billing_payment_id),
    CONSTRAINT debt_refunds_debt_fk FOREIGN KEY (debt_id, accommodation_id)
        REFERENCES debts (id, accommodation_id) ON DELETE RESTRICT,
    CONSTRAINT debt_refunds_cash_fk FOREIGN KEY (cash_entry_id, accommodation_id)
        REFERENCES cash_entries (id, accommodation_id) ON DELETE RESTRICT,
    -- Finance posts first; Billing inserts the corresponding refund before the shared transaction commits.
    CONSTRAINT debt_refunds_payment_fk FOREIGN KEY (billing_payment_id, accommodation_id)
        REFERENCES payments (id, accommodation_id) DEFERRABLE INITIALLY DEFERRED
);

-- P2/R7: remember room capacity at the date being reported, not today's active flag.
-- The legacy snapshot is known only from migration time; do not invent earlier activation history.
CREATE TABLE room_capacity_history_coverage (
    room_id text PRIMARY KEY,
    accommodation_id text NOT NULL,
    known_from timestamptz NOT NULL,
    FOREIGN KEY (room_id, accommodation_id) REFERENCES rooms (id, accommodation_id) ON DELETE RESTRICT
);
CREATE TABLE room_active_periods (
    id text PRIMARY KEY,
    accommodation_id text NOT NULL,
    room_id text NOT NULL,
    started_at timestamptz NOT NULL,
    ended_at timestamptz,
    CHECK (ended_at IS NULL OR ended_at >= started_at),
    FOREIGN KEY (room_id, accommodation_id) REFERENCES rooms (id, accommodation_id) ON DELETE RESTRICT
);
CREATE UNIQUE INDEX room_active_periods_open ON room_active_periods (room_id) WHERE ended_at IS NULL;
CREATE INDEX room_active_periods_window ON room_active_periods (accommodation_id, started_at);
INSERT INTO room_capacity_history_coverage (room_id, accommodation_id, known_from)
SELECT id, accommodation_id, CURRENT_TIMESTAMP FROM rooms;
INSERT INTO room_active_periods (id, accommodation_id, room_id, started_at)
SELECT 'opening:' || id, accommodation_id, id, CURRENT_TIMESTAMP FROM rooms WHERE is_active;

-- P2/R12: immutable service sales and signed later corrections, in the operation's local report day.
CREATE TABLE inventory_service_sale_entries (
    accommodation_id text NOT NULL,
    order_id text NOT NULL,
    order_version bigint NOT NULL,
    item_id text NOT NULL,
    qty_delta bigint NOT NULL,
    revenue_delta bigint NOT NULL,
    occurred_at timestamptz NOT NULL,
    PRIMARY KEY (accommodation_id, order_id, order_version, item_id),
    FOREIGN KEY (order_id, accommodation_id) REFERENCES service_orders (id, accommodation_id) ON DELETE RESTRICT,
    FOREIGN KEY (item_id, accommodation_id) REFERENCES catalog_items (id, accommodation_id) ON DELETE RESTRICT,
    CHECK (qty_delta <> 0 OR revenue_delta <> 0)
);
CREATE INDEX inventory_service_sale_entries_period ON inventory_service_sale_entries (accommodation_id, occurred_at, item_id);
-- Legacy baseline preserves the surviving served projection; previously overwritten revisions cannot be recovered.
INSERT INTO inventory_service_sale_entries (accommodation_id, order_id, order_version, item_id, qty_delta, revenue_delta, occurred_at)
SELECT o.accommodation_id, o.id, o.version, i.item_id, sum(i.qty), sum(i.line_total), o.served_at
FROM service_orders o JOIN service_order_items i ON i.order_id = o.id AND i.accommodation_id = o.accommodation_id
WHERE o.status = 'SERVED'
GROUP BY o.accommodation_id, o.id, o.version, i.item_id, o.served_at;

-- P2/B6: keep the visible folio line current, but never rewrite its historical service revenue.
ALTER TABLE folio_charges ADD CONSTRAINT folio_charges_tenant_folio_identity UNIQUE (id, folio_id, accommodation_id);
CREATE TABLE billing_service_revenue_entries (
    id text PRIMARY KEY,
    accommodation_id text NOT NULL,
    folio_id text NOT NULL,
    charge_id text NOT NULL,
    amount bigint NOT NULL,
    vat_amount bigint NOT NULL,
    posted_at timestamptz NOT NULL,
    FOREIGN KEY (charge_id, folio_id, accommodation_id)
        REFERENCES folio_charges (id, folio_id, accommodation_id) ON DELETE RESTRICT
);
CREATE INDEX billing_service_revenue_entries_period ON billing_service_revenue_entries (accommodation_id, posted_at);
-- Preserve the existing projection as baseline, without claiming to recover already-lost prior revisions.
INSERT INTO billing_service_revenue_entries (id, accommodation_id, folio_id, charge_id, amount, vat_amount, posted_at)
SELECT 'opening:' || id, accommodation_id, folio_id, id, amount, vat_amount, created_at
FROM folio_charges WHERE type = 'SERVICE';


-- Support: free-trial duplicate guard and cancellation reasons (PR #232).
-- Free-trial requests: one active request per contact, and why a request was cancelled.
-- phone_key is the phone without spaces, dots, dashes or parentheses, with +84/0084 written as 0
-- (TrialRequest.phoneKey); an email or phone_key with an OPEN or CLAIMED request refuses a new one.
-- Requests cancelled before this release keep no reason.
ALTER TABLE support_trial_requests
    ADD COLUMN phone_key text,
    ADD COLUMN cancel_reason text,
    ADD COLUMN cancel_note text;
WITH keys AS (
    SELECT id, regexp_replace(phone, '[[:space:]().-]', '', 'g') AS compact FROM support_trial_requests
)
UPDATE support_trial_requests t
SET phone_key = COALESCE(NULLIF(CASE
                                    WHEN k.compact LIKE '+84%' THEN '0' || substr(k.compact, 4)
                                    WHEN k.compact LIKE '0084%' THEN '0' || substr(k.compact, 5)
                                    ELSE k.compact
                                END, ''), btrim(t.phone))
FROM keys k
WHERE k.id = t.id;
ALTER TABLE support_trial_requests
    ALTER COLUMN phone_key SET NOT NULL,
    ADD CONSTRAINT support_trial_requests_phone_key_check CHECK (length(phone_key) BETWEEN 1 AND 32),
    ADD CONSTRAINT support_trial_requests_cancel_reason_check
        CHECK (cancel_reason IN ('UNREACHABLE', 'NO_LONGER_NEEDED', 'INVALID', 'OTHER')),
    ADD CONSTRAINT support_trial_requests_cancel_note_check
        CHECK (cancel_note IS NULL OR length(btrim(cancel_note)) BETWEEN 1 AND 500),
    ADD CONSTRAINT support_trial_requests_cancel_only_cancelled
        CHECK (status = 'CANCELLED' OR (cancel_reason IS NULL AND cancel_note IS NULL)),
    ADD CONSTRAINT support_trial_requests_cancel_note_has_reason CHECK (cancel_note IS NULL OR cancel_reason IS NOT NULL),
    ADD CONSTRAINT support_trial_requests_other_has_note CHECK (cancel_reason IS DISTINCT FROM 'OTHER' OR cancel_note IS NOT NULL);
CREATE INDEX support_trial_requests_active_email_idx ON support_trial_requests (lower(email))
    WHERE status IN ('OPEN', 'CLAIMED');
CREATE INDEX support_trial_requests_active_phone_idx ON support_trial_requests (phone_key)
    WHERE status IN ('OPEN', 'CLAIMED');

-- B10: client retries and internal guest-cash receipts have separate namespaces.
ALTER TABLE payments ADD COLUMN idempotency_source text NOT NULL DEFAULT 'CLIENT';
ALTER TABLE payments ADD CONSTRAINT payments_idempotency_source_check
    CHECK (idempotency_source IN ('CLIENT', 'INTERNAL'));
-- Prefix alone is not provenance: migrate only receipts actually linked to a matching order.
UPDATE payments p SET idempotency_source = 'INTERNAL'
FROM service_orders o, folios f
WHERE o.cash_payment_id = p.id AND o.accommodation_id = p.accommodation_id
  AND f.id = p.folio_id AND f.accommodation_id = p.accommodation_id AND f.booking_id = o.booking_id
  AND p.kind = 'PAYMENT' AND p.method = 'CASH'
  AND p.idempotency_key = 'guest-cash:' || o.id
  AND p.reference = o.code AND p.amount = o.cash_amount;
ALTER TABLE payments DROP CONSTRAINT payments_u1;
ALTER TABLE payments ADD CONSTRAINT payments_u1 UNIQUE (accommodation_id, idempotency_source, idempotency_key);


-- Booking: retain creation identity across response loss and concurrent retries.
CREATE TABLE booking_creation_requests (
    accommodation_id text NOT NULL,
    actor_type text NOT NULL,
    actor_id text NOT NULL,
    idempotency_key varchar(200) NOT NULL CHECK (length(btrim(idempotency_key)) > 0),
    request_fingerprint varchar(64) NOT NULL CHECK (request_fingerprint ~ '^[0-9a-f]{64}$'),
    booking_id text NOT NULL,
    PRIMARY KEY (accommodation_id, actor_type, actor_id, idempotency_key),
    FOREIGN KEY (booking_id, accommodation_id) REFERENCES bookings (id, accommodation_id) ON DELETE RESTRICT
);

-- Hotel-wide business audit. Append-only facts join the originating business transaction.
CREATE TABLE hotel_audit_events (
 id text PRIMARY KEY,
 accommodation_id text NOT NULL REFERENCES accommodations(id) ON DELETE RESTRICT,
 action_code text NOT NULL,
 actor_type text NOT NULL CHECK (actor_type IN ('OWNER','STAFF','GUEST','SYSTEM')),
 actor_id text,
 actor_name text,
 target_type text NOT NULL,
 target_id text NOT NULL,
 occurred_at timestamptz NOT NULL,
 recorded_at timestamptz NOT NULL,
 changes jsonb NOT NULL DEFAULT '{}'::jsonb CHECK (jsonb_typeof(changes) = 'object'),
 details jsonb NOT NULL DEFAULT '{}'::jsonb CHECK (jsonb_typeof(details) = 'object'),
 reason text,
 deduplication_key text NOT NULL,
 correlation_id text,
 schema_version integer NOT NULL DEFAULT 1 CHECK (schema_version > 0),
 UNIQUE(accommodation_id,id),
 UNIQUE(accommodation_id,deduplication_key),
 CHECK (actor_type = 'SYSTEM' OR actor_id IS NOT NULL)
);
CREATE INDEX hotel_audit_events_timeline ON hotel_audit_events(accommodation_id,occurred_at DESC,id DESC);
CREATE INDEX hotel_audit_events_action ON hotel_audit_events(accommodation_id,action_code,occurred_at DESC,id DESC);
CREATE INDEX hotel_audit_events_actor ON hotel_audit_events(accommodation_id,actor_type,actor_id,occurred_at DESC,id DESC);
CREATE TABLE hotel_audit_event_links (
 accommodation_id text NOT NULL,
 event_id text NOT NULL,
 entity_type text NOT NULL,
 entity_id text NOT NULL,
 entity_label text,
 PRIMARY KEY(accommodation_id,event_id,entity_type,entity_id),
 FOREIGN KEY(accommodation_id,event_id) REFERENCES hotel_audit_events(accommodation_id,id) ON DELETE RESTRICT
);
CREATE INDEX hotel_audit_event_links_target ON hotel_audit_event_links(accommodation_id,entity_type,entity_id,event_id);
CREATE FUNCTION reject_hotel_audit_rewrite() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN RAISE EXCEPTION 'Hotel audit history is append-only'; END $$;
CREATE TRIGGER hotel_audit_events_append_only BEFORE UPDATE OR DELETE ON hotel_audit_events FOR EACH ROW EXECUTE FUNCTION reject_hotel_audit_rewrite();
CREATE TRIGGER hotel_audit_links_append_only BEFORE UPDATE OR DELETE ON hotel_audit_event_links FOR EACH ROW EXECUTE FUNCTION reject_hotel_audit_rewrite();
INSERT INTO authorization_permissions(code,domain_code,name,description,staff_assignable,is_active,created_at,updated_at)
VALUES ('audit.event.read','audit','Xem lịch sử hoạt động','Read hotel business audit including recorded financial details',true,true,now(),now());
-- Existing staff grants are deliberately unchanged. Owners are authorized by hotel ownership.
