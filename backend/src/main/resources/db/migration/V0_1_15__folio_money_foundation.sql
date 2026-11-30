-- 0.1.15 folio money foundation. V0_1_13 froze with v0.1.12-rc.3, so this round starts its own file; one section per item.

-- Folio round 1, every charge records its room. V0_1_10 proved the origin of ROOM lines only; the rest stayed empty. A line
-- that names its room keeps it, then the booking's own room, then the room of a reservation folio. A folio of a booking with
-- several rooms holding a line that names none takes the booking's first room: production has no such booking, and the label
-- only says where an old line sits. SET NOT NULL refuses the release if a line still has no room. The trigger guards ordinary
-- updates, so it leaves for this one backfill and returns unchanged.
DROP TRIGGER folio_charge_origin_immutable ON folio_charges;
UPDATE folio_charges c
SET origin_reservation_id = COALESCE(
    (SELECT r.id FROM reservations r
     WHERE r.accommodation_id = c.accommodation_id
       AND c.ref_type IN ('RESERVATION', 'BOOKING_ROOM', 'EARLY_CHECK_IN', 'LATE_CHECK_OUT', 'ROOM_LATE_CHECK_OUT')
       AND r.id = c.ref_id),
    (SELECT r.id FROM reservations r
     WHERE r.accommodation_id = c.accommodation_id
       AND c.ref_type = 'ROOM_CHECKOUT_EXTRA'
       AND r.id = regexp_replace(c.ref_id, ':[^:]*$', '')),
    (SELECT r.id FROM folios f
     JOIN reservations r ON r.accommodation_id = f.accommodation_id AND r.booking_id = f.booking_id
     WHERE f.id = c.folio_id AND f.accommodation_id = c.accommodation_id
     ORDER BY r.created_at, r.id LIMIT 1),
    (SELECT f.primary_reservation_id FROM folios f WHERE f.id = c.folio_id AND f.accommodation_id = c.accommodation_id),
    (SELECT m.reservation_id FROM folio_reservations m
     WHERE m.folio_id = c.folio_id AND m.accommodation_id = c.accommodation_id
     ORDER BY m.reservation_id LIMIT 1)
)
WHERE c.origin_reservation_id IS NULL;
SET CONSTRAINTS ALL IMMEDIATE;
ALTER TABLE folio_charges ALTER COLUMN origin_reservation_id SET NOT NULL;
CREATE TRIGGER folio_charge_origin_immutable BEFORE UPDATE OF origin_reservation_id ON folio_charges
    FOR EACH ROW EXECUTE FUNCTION billing_preserve_consumption_origin();

-- A payment carries a label, not a split: one room, or NULL for the whole group. Older payments are the whole group.
ALTER TABLE payments ADD COLUMN reservation_id text;
ALTER TABLE payments ADD CONSTRAINT payments_reservation_tenant_fk
    FOREIGN KEY (reservation_id, accommodation_id) REFERENCES reservations (id, accommodation_id) ON DELETE RESTRICT;

-- Folio round 1, cancel and no-show keep the money paid and nothing more is charged, so the 4-level no-show policy and the
-- fee waiver go. Past FEE_WAIVER lines stay on their folios and in reports; only the policy rows and the permission leave.
DELETE FROM business_policies WHERE key = 'booking.no_show';
DELETE FROM authorization_role_template_permissions WHERE permission_code = 'booking.booking.waive_fee';
DELETE FROM authorization_staff_permissions WHERE permission_code = 'booking.booking.waive_fee';
DELETE FROM authorization_staff_delegations WHERE permission_code = 'booking.booking.waive_fee';
DELETE FROM subscription_plan_entitlements WHERE permission_code = 'booking.booking.waive_fee';
UPDATE accommodation_staffs SET permission_codes = array_remove(permission_codes, 'booking.booking.waive_fee')
WHERE 'booking.booking.waive_fee' = ANY(permission_codes);
DELETE FROM authorization_permissions WHERE code = 'booking.booking.waive_fee';

-- Folio round 1, a room that leaves takes its share of the voucher and the rest stays. The room prices it took keep counting
-- for the voucher on every later change of the booking; 0 for a redemption whose rooms all stayed.
ALTER TABLE voucher_redemptions
    ADD COLUMN given_up_subtotal BIGINT NOT NULL DEFAULT 0,
    ADD CONSTRAINT voucher_redemptions_given_up_subtotal_check CHECK (given_up_subtotal >= 0);

-- Folio round 1, a desk sale collects VAT from now on. Past sales collected the pre-VAT total, so they drop their VAT
-- snapshot and keep showing what was collected; an unserved sale keeps its snapshot and collects VAT when it is served.
UPDATE service_orders SET vat_percent = NULL
WHERE booking_id IS NULL AND reservation_id IS NULL AND status IN ('SERVED', 'CANCELLED') AND vat_percent IS NOT NULL;

-- Folio round 1, the sales report shows the VAT beside the pre-VAT revenue. Each entry carries the signed VAT of its revision;
-- entries written before this release keep 0, as their business days are never rewritten.
-- An edit can shift a VAT rounding unit onto an item whose quantity and price stayed, which alone makes an entry.
ALTER TABLE inventory_service_sale_entries
    ADD COLUMN vat_delta BIGINT NOT NULL DEFAULT 0,
    DROP CONSTRAINT inventory_service_sale_entries_check,
    ADD CONSTRAINT inventory_service_sale_entries_check CHECK (qty_delta <> 0 OR revenue_delta <> 0 OR vat_delta <> 0);
