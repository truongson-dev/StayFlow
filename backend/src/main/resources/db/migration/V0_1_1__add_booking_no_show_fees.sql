-- Upgrade v0.1.0 to v0.1.1: no-show fees of the booking.no_show policy, VAT on folio lines, the internal inventory store, guest minimart orders, the Vietnamese room-inspection task wording, and releasing held tasks at shift end.
-- Flyway owns the transaction and schema history. Never edit V0_0_0 or V0_1_0.
SET LOCAL lock_timeout = '5s';
SET LOCAL statement_timeout = '15min';

-- A booking room whose guest never arrived gives its room back as NO_SHOW, apart from rooms the desk cancelled.
ALTER TABLE reservations DROP CONSTRAINT reservations_status_check;
ALTER TABLE reservations
    ADD CONSTRAINT reservations_status_check CHECK (status IN ('PENDING','IN_HOUSE','CHECKED_OUT','CANCELLED','NO_SHOW'));

-- Waiving a no-show or cancellation fee gives revenue away; only explicit holders may do it.
INSERT INTO authorization_permissions(code, domain_code, name, staff_assignable, created_at, updated_at) VALUES
 ('booking.booking.waive_fee', 'booking', 'Waive no-show and cancellation fees', true, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP);

-- The manager template holds every staff permission; existing staff memberships are not widened.
INSERT INTO authorization_role_template_permissions(role_code, permission_code) VALUES
 ('manager', 'booking.booking.waive_fee');

-- Prices are before VAT. A folio line keeps the VAT rate it was posted at (NULL: not subject to VAT, KCT) and its VAT,
-- so the guest pays amount + vat_amount; no-show and cancellation fees carry none. Earlier lines carried no VAT.
ALTER TABLE folio_charges
    ADD COLUMN vat_percent integer,
    ADD COLUMN vat_amount bigint NOT NULL DEFAULT 0;
ALTER TABLE folio_charges
    ADD CONSTRAINT folio_charges_vat_check CHECK (
        (vat_percent IS NULL AND vat_amount = 0)
        OR (vat_percent IS NOT NULL AND vat_percent BETWEEN 0 AND 100 AND type <> 'CANCELLATION_FEE'
            AND ref_type IS DISTINCT FROM 'FEE_WAIVER'));

-- An e-invoice line follows its folio line: a NULL rate is printed as KCT.
ALTER TABLE einvoice_lines ALTER COLUMN vat_percent DROP NOT NULL;
ALTER TABLE einvoice_lines DROP CONSTRAINT einvoice_lines_check;
ALTER TABLE einvoice_lines
    ADD CONSTRAINT einvoice_lines_check CHECK (line_no >= 1 AND quantity >= 1 AND total = amount + vat_amount
        AND ((vat_percent IS NULL AND vat_amount = 0) OR (vat_percent IS NOT NULL AND vat_percent BETWEEN 0 AND 100)));

-- Catalog items are subject to VAT unless the owner unticks them; an order item keeps the flag it was ordered with.
ALTER TABLE catalog_items ALTER COLUMN has_vat SET DEFAULT true;
UPDATE catalog_items SET has_vat = true WHERE NOT has_vat;
ALTER TABLE service_order_items ADD COLUMN has_vat boolean NOT NULL DEFAULT true;
ALTER TABLE service_order_items ALTER COLUMN has_vat DROP DEFAULT;

-- Inventory keeps two stores: FRONT (catalog_items, sold to guests) and INTERNAL (consumables the hotel uses itself,
-- never sold, so no price or VAT). Existing items, documents and movements belong to FRONT. A document posts to one
-- store; its lines and movements reference an item of that store.
CREATE TABLE internal_items (
    id text NOT NULL,
    accommodation_id text NOT NULL,
    code text NOT NULL,
    name text NOT NULL,
    item_group text NOT NULL,
    unit text NOT NULL,
    stock integer NOT NULL DEFAULT 0,
    low_threshold integer NOT NULL DEFAULT 0,
    is_active boolean NOT NULL DEFAULT true,
    created_at timestamptz NOT NULL,
    updated_at timestamptz NOT NULL,
    CONSTRAINT internal_items_pkey PRIMARY KEY (id),
    CONSTRAINT internal_items_u1 UNIQUE (accommodation_id, code),
    CONSTRAINT internal_items_u2 UNIQUE (id, accommodation_id),
    CONSTRAINT internal_items_accommodation_fk FOREIGN KEY (accommodation_id) REFERENCES accommodations (id) ON DELETE RESTRICT,
    CONSTRAINT internal_items_group_check CHECK (item_group IN ('AMENITY','LINEN','CLEANING','OTHER')),
    CONSTRAINT internal_items_stock_check CHECK (stock >= 0),
    CONSTRAINT internal_items_threshold_check CHECK (low_threshold >= 0),
    CONSTRAINT internal_items_name_check CHECK (char_length(name) BETWEEN 1 AND 160)
);

ALTER TABLE inventory_documents ADD COLUMN store text NOT NULL DEFAULT 'FRONT';
ALTER TABLE inventory_documents ALTER COLUMN store DROP DEFAULT;
ALTER TABLE inventory_documents ADD CONSTRAINT inventory_documents_store_check CHECK (store IN ('FRONT','INTERNAL'));

ALTER TABLE inventory_document_lines
    ALTER COLUMN item_id DROP NOT NULL,
    ADD COLUMN internal_item_id text,
    ADD CONSTRAINT inventory_document_lines_internal_item_fk FOREIGN KEY (internal_item_id, accommodation_id)
        REFERENCES internal_items (id, accommodation_id) ON DELETE RESTRICT,
    ADD CONSTRAINT inventory_document_lines_store_check CHECK (num_nonnulls(item_id, internal_item_id) = 1);

ALTER TABLE inventory_movements
    ALTER COLUMN item_id DROP NOT NULL,
    ADD COLUMN internal_item_id text,
    ADD CONSTRAINT inventory_movements_internal_item_fk FOREIGN KEY (internal_item_id, accommodation_id)
        REFERENCES internal_items (id, accommodation_id) ON DELETE RESTRICT,
    ADD CONSTRAINT inventory_movements_store_check CHECK (num_nonnulls(item_id, internal_item_id) = 1);
CREATE INDEX inventory_movements_internal_item ON inventory_movements (internal_item_id, created_at, id);

-- A guest orders from the PWA minimart for their own stay: the order holds its stock from placement, its delivery is
-- one guest request task, and the guest chose up front to pay the housekeeper cash or to charge it to the room.
ALTER TABLE service_orders
    ADD COLUMN reservation_id text,
    ADD COLUMN task_id text,
    ADD COLUMN settlement text,
    ADD CONSTRAINT service_orders_reservation_fk FOREIGN KEY (reservation_id, booking_id, accommodation_id)
        REFERENCES reservations (id, booking_id, accommodation_id) ON DELETE RESTRICT,
    ADD CONSTRAINT service_orders_task_fk FOREIGN KEY (task_id, accommodation_id) REFERENCES requests (id, accommodation_id) ON DELETE RESTRICT,
    ADD CONSTRAINT service_orders_task_uq UNIQUE (task_id),
    ADD CONSTRAINT service_orders_guest_check CHECK (num_nonnulls(reservation_id, task_id, settlement) IN (0, 3)),
    ADD CONSTRAINT service_orders_settlement_check CHECK (settlement IS NULL OR settlement IN ('CASH','ROOM'));
CREATE INDEX service_orders_reservation ON service_orders (reservation_id, created_at DESC, id DESC) WHERE reservation_id IS NOT NULL;

-- The housekeeper who delivers a cash guest order says whether the guest paid them; that cash (VAT included) waits
-- with them until reception receives it as one folio payment. A guest who did not pay settles the folio at checkout.
ALTER TABLE service_orders
    ADD COLUMN cash_collected_by text,
    ADD COLUMN cash_amount bigint,
    ADD COLUMN cash_collected_at timestamptz,
    ADD COLUMN cash_payment_id text,
    ADD COLUMN cash_received_at timestamptz,
    ADD CONSTRAINT service_orders_cash_collector_fk FOREIGN KEY (cash_collected_by, accommodation_id)
        REFERENCES accommodation_staffs (id, accommodation_id) ON DELETE RESTRICT,
    ADD CONSTRAINT service_orders_cash_payment_fk FOREIGN KEY (cash_payment_id) REFERENCES payments (id) ON DELETE RESTRICT,
    ADD CONSTRAINT service_orders_cash_payment_uq UNIQUE (cash_payment_id),
    ADD CONSTRAINT service_orders_cash_check CHECK (
        num_nonnulls(cash_collected_by, cash_amount, cash_collected_at) IN (0, 3)
        AND (cash_collected_by IS NULL OR (settlement = 'CASH' AND status IN ('SERVED','CANCELLED') AND cash_amount >= 1))
        AND num_nonnulls(cash_payment_id, cash_received_at) IN (0, 2)
        AND (cash_payment_id IS NULL OR cash_collected_by IS NOT NULL)
    );
CREATE INDEX service_orders_pending_cash ON service_orders (accommodation_id, cash_collected_at, id)
    WHERE cash_collected_by IS NOT NULL AND cash_payment_id IS NULL;

-- System checkout tasks read in Vietnamese like the cleaning task; earlier room inspections get the same wording.
UPDATE requests SET content = 'Kiểm tra buồng trước khi khách trả phòng.'
WHERE origin = 'checkout_inspection' AND content = 'Checkout inspection';

-- A staff member's shift-ending warning has no task, channel or process source, like a guest checkout request.
ALTER TABLE notifications DROP CONSTRAINT notifications_source_check;
ALTER TABLE notifications ADD CONSTRAINT notifications_source_check CHECK (
    (kind = 'CHANNEL_MESSAGE' AND request_id IS NULL AND channel_id IS NOT NULL AND message_id IS NOT NULL AND process_id IS NULL)
    OR (kind = 'PROCESS_BOTTLENECK' AND request_id IS NULL AND channel_id IS NULL AND message_id IS NULL AND process_id IS NOT NULL)
    OR (kind IN ('CHECKOUT_REQUESTED', 'WORK_SHIFT_ENDING') AND request_id IS NULL AND channel_id IS NULL AND message_id IS NULL
        AND process_id IS NULL)
    OR (kind NOT IN ('CHANNEL_MESSAGE', 'PROCESS_BOTTLENECK', 'CHECKOUT_REQUESTED', 'WORK_SHIFT_ENDING') AND request_id IS NOT NULL
        AND channel_id IS NULL AND message_id IS NULL AND process_id IS NULL)
);

-- The shift-end sweep pages every held task across hotels.
CREATE INDEX idx_requests_holder_scan ON requests(accommodation_id, id) WHERE status IN ('claimed', 'force_assigned');
