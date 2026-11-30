-- Upgrade v0.1.1 to v0.1.2: guest retention links, stays priced per business date, the cash business day close,
-- folio payments on account (receivables), no-shows at that close, out-of-order room periods, Vietnamese labels
-- on the guest service request process map (and room for its longer gateway labels), readable Support ticket codes and
-- profile nationalities from stays.
-- Flyway owns the transaction and schema history. Never edit V0_0_0, V0_1_0 or V0_1_1.
SET LOCAL lock_timeout = '5s';
SET LOCAL statement_timeout = '15min';

-- Guest retention keeps a profile while an open booking holds one of its stay identities; the purge job and checkout
-- look those links up by profile.
CREATE INDEX IF NOT EXISTS guest_common_profile_links ON guest_common (accommodation_id, guest_id)
    WHERE guest_id IS NOT NULL AND role IS NOT NULL AND booking_id IS NOT NULL;

-- Pricing charges a stay per business date (contract 02 §2). A booking room keeps the breakdown it was sold at, so
-- extending an in-house stay prices only the added nights and reports count the nights that were charged.
-- Rerun-safe: the column is added once and its check is dropped before it is added again.
ALTER TABLE reservations ADD COLUMN IF NOT EXISTS priced_dates jsonb NOT NULL DEFAULT '[]'::jsonb;
ALTER TABLE reservations DROP CONSTRAINT IF EXISTS reservations_priced_dates_check;
ALTER TABLE reservations
    ADD CONSTRAINT reservations_priced_dates_check CHECK (jsonb_typeof(priced_dates) = 'array');
COMMENT ON COLUMN reservations.priced_dates IS
    'Booking room price per business date, [{"date":"yyyy-MM-dd","amount":VND}] in date order; sums to room_total. Empty for operational stays. A night slept before a room move also names its "roomId" and "roomTypeId".';

-- Existing booking rooms get the breakdown their total stands for. DAY: room_total spread evenly over its calendar
-- nights (at least one), the remainder on the last night, as occupancy reports already split it. HOUR: one charge on
-- the check-in date. OVERNIGHT: one charge on the night it sleeps under the default 22:00-12:00 window (a stay that
-- starts before 12:00 sleeps the night before). Rows already broken down are left alone, so a rerun changes nothing.
WITH stays AS (
    SELECT r.id,
           r.rate_plan,
           r.room_total,
           (b.check_in_at AT TIME ZONE a.time_zone) AS local_in,
           (b.check_out_at AT TIME ZONE a.time_zone)::date AS out_date
    FROM reservations r
    JOIN bookings b ON b.id = r.booking_id AND b.accommodation_id = r.accommodation_id
    JOIN accommodations a ON a.id = r.accommodation_id
    WHERE r.priced_dates = '[]'::jsonb
), nights AS (
    SELECT id,
           room_total,
           CASE WHEN rate_plan = 'DAY' THEN GREATEST(1, out_date - local_in::date) ELSE 1 END AS n,
           CASE WHEN rate_plan = 'OVERNIGHT' AND local_in::time < time '12:00' THEN local_in::date - 1
                ELSE local_in::date END AS first_date
    FROM stays
)
UPDATE reservations r
SET priced_dates = (
    SELECT jsonb_agg(
               jsonb_build_object(
                   'date', to_char(nights.first_date + i, 'YYYY-MM-DD'),
                   'amount', nights.room_total / nights.n + CASE WHEN i = nights.n - 1 THEN nights.room_total % nights.n ELSE 0 END
               ) ORDER BY i)
    FROM generate_series(0, nights.n - 1) AS i
)
FROM nights
WHERE r.id = nights.id;

-- finance.cash_shift_mode gains businessDayClosesAt: the time of the next morning at which a business date's cash
-- day closes, so a shift opened by night staff stays usable past midnight and turns overdue only after it.
-- Stored values are exact objects, so every stored row takes the default 06:00. Rerun-safe: rows that already
-- carry the field are left as they are.
UPDATE business_policies
SET value = value || '{"businessDayClosesAt": "06:00"}'::jsonb,
    updated_at = now()
WHERE key = 'finance.cash_shift_mode'
  AND NOT (value ? 'businessDayClosesAt');

-- A folio payment is backed by money through the desk (a cash book line) or by a receivable (OPERA Direct Bill /
-- City Ledger): OTA_COLLECT opens a receivable against the OTA and DIRECT_BILL ("Chuyển công nợ") settles the
-- remaining balance with a receivable of a chosen debtor. Neither touches the cash book or a cash shift; finance
-- collects the debt later. A refund on account credits its payment's receivable. Earlier OTA_COLLECT rows keep their
-- cash lines. Rerun-safe: constraints are dropped before they are added again.
ALTER TABLE payments ALTER COLUMN cash_entry_id DROP NOT NULL;
ALTER TABLE payments ADD COLUMN IF NOT EXISTS debt_id text;
ALTER TABLE payments DROP CONSTRAINT IF EXISTS payments_debt_fk;
ALTER TABLE payments
    ADD CONSTRAINT payments_debt_fk FOREIGN KEY (debt_id, accommodation_id) REFERENCES debts (id, accommodation_id) ON DELETE RESTRICT;
ALTER TABLE payments DROP CONSTRAINT IF EXISTS payments_method_check;
ALTER TABLE payments
    ADD CONSTRAINT payments_method_check CHECK (method IN ('CASH','CARD','BANK_TRANSFER','EWALLET','OTA_COLLECT','DIRECT_BILL'));
ALTER TABLE payments DROP CONSTRAINT IF EXISTS payments_backing_check;
ALTER TABLE payments
    ADD CONSTRAINT payments_backing_check CHECK (
        num_nonnulls(cash_entry_id, debt_id) = 1
        AND (debt_id IS NULL OR (cash_shift_id IS NULL AND method IN ('OTA_COLLECT','DIRECT_BILL')))
        AND (method <> 'DIRECT_BILL' OR debt_id IS NOT NULL));
CREATE UNIQUE INDEX IF NOT EXISTS payments_debt_unique ON payments (debt_id) WHERE kind = 'PAYMENT';

INSERT INTO authorization_permissions(code, domain_code, name, staff_assignable, created_at, updated_at) VALUES
 ('billing.folio.transfer_receivable', 'billing', 'Transfer folio balance to receivables', true, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP)
ON CONFLICT (code) DO NOTHING;

-- Extending credit is a manager and accountant decision; existing staff memberships are not widened.
INSERT INTO authorization_role_template_permissions(role_code, permission_code) VALUES
 ('manager', 'billing.folio.transfer_receivable'),
 ('accountant', 'billing.folio.transfer_receivable')
ON CONFLICT DO NOTHING;

-- B39 room move: a stay's open tasks follow the guest to the new room while its finished ones keep the room they were
-- done in, so a task's room is no longer always its stay's current room and the (reservation_id, room_id) key gives
-- way to the stay key. The application still opens a stay's tasks in the stay's room.
ALTER TABLE requests DROP CONSTRAINT IF EXISTS requests_f45;
ALTER TABLE requests DROP CONSTRAINT IF EXISTS requests_reservation_fk;
ALTER TABLE requests ADD CONSTRAINT requests_reservation_fk
    FOREIGN KEY (reservation_id) REFERENCES reservations (id) ON DELETE RESTRICT;

-- booking.hold loses noShowAfterHours: a booking turns no-show when the business day of its arrival closes at
-- finance.cash_shift_mode.businessDayClosesAt, not a number of hours after check-in (B36). Stored values are exact
-- objects, so the field leaves every stored row. Rerun-safe: rows without it are left as they are.
UPDATE business_policies
SET value = value - 'noShowAfterHours',
    updated_at = now()
WHERE key = 'booking.hold'
  AND value ? 'noShowAfterHours';

-- Out-of-order rooms (B57): a room in MAINTENANCE is not for sale, so reports leave its room-nights out of the rooms
-- available (OPERA and STR count out-of-order rooms that way). Property opens a period when a room enters MAINTENANCE
-- and closes it when the room leaves it; at most one period per room is open.
CREATE TABLE IF NOT EXISTS room_out_of_order_periods (
    id text NOT NULL,
    accommodation_id text NOT NULL,
    room_id text NOT NULL,
    started_at timestamptz NOT NULL,
    ended_at timestamptz,
    CONSTRAINT room_out_of_order_periods_pkey PRIMARY KEY (id),
    CONSTRAINT room_out_of_order_periods_room_fkey FOREIGN KEY (room_id, accommodation_id)
        REFERENCES rooms (id, accommodation_id) ON DELETE CASCADE,
    CONSTRAINT room_out_of_order_periods_check CHECK (ended_at IS NULL OR ended_at >= started_at)
);
CREATE UNIQUE INDEX IF NOT EXISTS room_out_of_order_periods_open ON room_out_of_order_periods (room_id)
    WHERE ended_at IS NULL;
CREATE INDEX IF NOT EXISTS room_out_of_order_periods_window ON room_out_of_order_periods (accommodation_id, started_at);

-- Rooms already in MAINTENANCE get an open period from their last update, the closest known start. Rerun-safe: a room
-- with an open period is left alone.
INSERT INTO room_out_of_order_periods (id, accommodation_id, room_id, started_at)
SELECT gen_random_uuid()::text, r.accommodation_id, r.id, r.updated_at
FROM rooms r
JOIN room_statuses s ON s.id = r.room_status_id AND s.accommodation_id = r.accommodation_id
WHERE s.code = 'MAINTENANCE'
  AND NOT EXISTS (SELECT 1 FROM room_out_of_order_periods p WHERE p.room_id = r.id AND p.ended_at IS NULL);

-- B79 per-room reinstate: a NO_SHOW room of a CHECKED_IN booking can be reinstated on the business date it was marked
-- no-show (OPERA Cloud "Reinstating No Show Reservations"), so each room keeps when it turned no-show. A room
-- reinstated inside an in-house booking keeps when that happened as its expected arrival, so the no-show job judges it
-- by that business date rather than the booking's first arrival. Existing NO_SHOW rooms take the time of their
-- room_no_show history entry, else their booking's no-show, else their last update. Rerun-safe: columns are added once
-- and only rooms without a time are filled.
ALTER TABLE reservations ADD COLUMN IF NOT EXISTS no_show_at timestamptz;
ALTER TABLE reservations ADD COLUMN IF NOT EXISTS reinstated_at timestamptz;
UPDATE reservations r
SET no_show_at = COALESCE(
        (SELECT max(h.created_at) FROM booking_history h
         WHERE h.booking_id = r.booking_id AND h.action = 'room_no_show' AND h.detail -> 'bookingRoomIds' ? r.id),
        (SELECT b.no_show_at FROM bookings b WHERE b.id = r.booking_id AND b.accommodation_id = r.accommodation_id),
        r.updated_at)
WHERE r.status = 'NO_SHOW'
  AND r.booking_id IS NOT NULL
  AND r.no_show_at IS NULL;

-- Room checkout request (B73): on a booking with other rooms still in house, a guest asking to check out from the guest
-- app checks out only their own room; the row keeps when they asked until the desk checks the room out or cancels.
ALTER TABLE reservations ADD COLUMN IF NOT EXISTS checkout_requested_at timestamptz;

-- Guest service request process map (R6-web-15): the seeded Process_GuestServiceRequest version 1 reads in plain
-- Vietnamese. Only `name` attributes change; element ids, flows and diagram geometry stay, so recorded cases and DiFlow
-- (which receives element ids only, never the XML) are unaffected. Rerun-safe: each name is set, not appended,
-- and the row is written only when its XML changes.
DO $$
DECLARE
    label record;
    definition text;
BEGIN
    SELECT bpmn_file::text INTO definition
    FROM bpmn_processes
    WHERE id = 'Process_GuestServiceRequest' AND version = 1;
    IF definition IS NULL THEN
        RETURN;
    END IF;
    FOR label IN
        SELECT * FROM (VALUES
            ('Participant_GuestServiceRequest', 'Quy trình tiếp nhận và xử lý yêu cầu dịch vụ buồng phòng'),
            ('Lane_Guest', 'Khách hàng'),
            ('Lane_Reception', 'Lễ tân'),
            ('Lane_Housekeeping', 'Nhân viên buồng phòng'),
            ('Flow_3', 'Có (ghi âm)'),
            ('Flow_4', 'Không (nhập văn bản)'),
            ('Flow_15', 'Có người nhận việc'),
            ('Flow_16', 'Chờ thêm 5 phút'),
            ('Gateway_MergeRequestInput', 'Hợp luồng tiếp nhận'),
            ('Task_RecordVoiceRequest', 'Nhấn giữ nút ghi âm và nói nội dung yêu cầu'),
            ('Gateway_InputMethod', 'Khách chọn gửi bằng giọng nói?'),
            ('Task_BeginRequest', 'Khách bắt đầu nhập yêu cầu dịch vụ'),
            ('StartEvent_ServiceNeeded', 'Phát sinh nhu cầu dọn phòng hoặc dịch vụ'),
            ('Task_LocateRoomAndFilterStaff', 'Hệ thống xác định phòng và lọc nhân viên phù hợp'),
            ('Task_BroadcastRequest', 'Phân phối thông minh: chờ nhân viên nhận việc'),
            ('Gateway_AwaitFirstClaim', 'Chờ phản hồi trong 5 phút'),
            ('Timer_ReminderDue', 'Hết 5 phút'),
            ('Task_SendReminder', 'Gửi thông báo nhắc nhở nhóm buồng phòng'),
            ('Task_PerformService', 'Nhân viên đến phòng dọn dẹp hoặc cấp đồ'),
            ('Timer_EscalationDue', 'Thêm 5 phút vẫn chưa có người nhận'),
            ('Task_ReceptionAssignStaff', 'Lễ tân nhận cảnh báo: chỉ định nhân viên cụ thể'),
            ('Event_TaskClaimed', 'Có nhân viên nhận việc'),
            ('Task_NotifyGuestCompletion', 'Khách nhận thông báo hoàn tất và đánh giá dịch vụ'),
            ('EndEvent_RequestCompleted', 'Yêu cầu hoàn tất thành công'),
            ('Task_TypeTextRequest', 'Nhập nội dung yêu cầu dịch vụ vào ô văn bản')
        ) AS labels (element_id, name)
    LOOP
        definition := regexp_replace(definition, '(id="' || label.element_id || '" name=")[^"]*"', '\1' || label.name || '"');
        IF position('id="' || label.element_id || '" name="' || label.name || '"' IN definition) = 0 THEN
            RAISE EXCEPTION 'BPMN element % has no name to relabel', label.element_id;
        END IF;
    END LOOP;
    UPDATE bpmn_processes
    SET bpmn_file = XMLPARSE(DOCUMENT definition), updated_at = CURRENT_TIMESTAMP
    WHERE id = 'Process_GuestServiceRequest' AND version = 1 AND bpmn_file::text IS DISTINCT FROM definition;
END $$;

-- Readable Support ticket codes (R6-web-11): TK<YY>-<NNNN> like booking BK and debt CN codes, numbered from 0001 per
-- hotel, or per Agency for an Agency's own tickets, within the calendar year of the opening date in the hotel's zone
-- (an Agency's tickets in Asia/Ho_Chi_Minh). A code is unique within its hotel or Agency instead of across StayFlow.
-- Existing T-<uuid> codes are renumbered in opening order after any TK code of the same scope and year, and the Admin
-- inbox rows quoting them follow. Rerun-safe: the global key is dropped once, the scoped keys are created once and
-- only T- codes are renumbered.
ALTER TABLE support_tickets DROP CONSTRAINT IF EXISTS support_tickets_code_key;
CREATE UNIQUE INDEX IF NOT EXISTS support_tickets_accommodation_code ON support_tickets (accommodation_id, code)
    WHERE accommodation_id IS NOT NULL;
CREATE UNIQUE INDEX IF NOT EXISTS support_tickets_agency_code ON support_tickets (agency_id, code)
    WHERE agency_id IS NOT NULL;
WITH legacy AS (
    SELECT t.id,
           t.accommodation_id,
           t.agency_id,
           t.created_at,
           'TK' || to_char(t.created_at AT TIME ZONE COALESCE(a.time_zone, 'Asia/Ho_Chi_Minh'), 'YY') || '-' AS prefix
    FROM support_tickets t
    LEFT JOIN accommodations a ON a.id = t.accommodation_id
    WHERE t.code LIKE 'T-%'
), numbered AS (
    SELECT l.id,
           l.prefix,
           row_number() OVER (PARTITION BY l.accommodation_id, l.agency_id, l.prefix ORDER BY l.created_at, l.id)
               + COALESCE((SELECT max(substring(s.code FROM 6)::integer)
                           FROM support_tickets s
                           WHERE s.accommodation_id IS NOT DISTINCT FROM l.accommodation_id
                             AND s.agency_id IS NOT DISTINCT FROM l.agency_id
                             AND s.code ~ ('^' || l.prefix || '[0-9]{1,9}$')), 0) AS n
    FROM legacy l
)
UPDATE support_tickets t
SET code = numbered.prefix || lpad(numbered.n::text, greatest(4, length(numbered.n::text)), '0')
FROM numbered
WHERE t.id = numbered.id;
UPDATE admin_notifications n
SET params = jsonb_set(n.params, '{ticketCode}', to_jsonb(t.code))
FROM support_tickets t
WHERE t.id = n.ticket_id
  AND n.params ->> 'ticketCode' LIKE 'T-%'
  AND n.params ->> 'ticketCode' <> t.code;

-- R6-web-06: check-in now gives a profile without a nationality that of the stay identity linked to it. Existing
-- profiles take the nationality of their linked stay identities: the representative first, then the latest. Rerun-safe:
-- only profiles without a nationality are filled.
UPDATE guests g
SET nationality = linked.nationality,
    updated_at = CURRENT_TIMESTAMP
FROM (
    SELECT DISTINCT ON (gc.accommodation_id, gc.guest_id) gc.accommodation_id, gc.guest_id, gc.nationality
    FROM guest_common gc
    WHERE gc.guest_id IS NOT NULL
      AND gc.role IS NOT NULL
      AND gc.id <> gc.guest_id
      AND gc.nationality IS NOT NULL
    ORDER BY gc.accommodation_id, gc.guest_id, (gc.role = 'REPRESENTATIVE') DESC, gc.updated_at DESC
) linked
WHERE g.id = linked.guest_id
  AND g.accommodation_id = linked.accommodation_id
  AND g.nationality IS NULL;

-- Guest service request process map (R7-15): the Vietnamese gateway names are longer than the English ones the diagram
-- was laid out for, so "Khách chọn gửi bằng giọng nói?" (right of its gateway) ran into "Hợp luồng tiếp nhận" (left of
-- the merge gateway). The merge label moves to the right of its gateway, past the outgoing flow, where the lane is
-- empty. Only that label's bounds change; names, ids, flows and every other shape stay. Rerun-safe: the old bounds are
-- replaced once, and the row is written only when its XML changes.
UPDATE bpmn_processes
SET bpmn_file = XMLPARSE(DOCUMENT regexp_replace(
        bpmn_file::text,
        '(bpmnElement="Gateway_MergeRequestInput"[^>]*>\s*<dc:Bounds[^>]*/>\s*<bpmndi:BPMNLabel>\s*<dc:Bounds )x="591\.5" y="194" width="73" height="27"',
        '\1x="758" y="194" width="124" height="27"')),
    updated_at = CURRENT_TIMESTAMP
WHERE id = 'Process_GuestServiceRequest' AND version = 1
  AND bpmn_file::text ~ 'bpmnElement="Gateway_MergeRequestInput"[^>]*>\s*<dc:Bounds[^>]*/>\s*<bpmndi:BPMNLabel>\s*<dc:Bounds x="591\.5" y="194"';
