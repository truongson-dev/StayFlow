-- 0.1.22 Analytics page of the Console: guests, cash flow and demand of one hotel (owner decision 2026-11-02).
--
-- Who: only the Owner and the hotel manager. A permission that is not staff-assignable is held by exactly those two
-- (the Owner holds every active permission, the tenant administrator the whole active catalog), as `chatbot.chat.use`
-- is, so no role template row or staff grant is written and no existing staff member gains the page.
-- Plan: the page is part of the Operations insights cluster, so a hotel whose plan lacks the cluster is refused by the
-- entitlement check and the Console shows no entry for it.
INSERT INTO authorization_permissions(code, domain_code, name, description, staff_assignable, is_active, created_at, updated_at)
VALUES ('reporting.analytics.read', 'reporting', 'Xem phân tích',
        'Đọc phân tích khách, dòng tiền và nhu cầu của một cơ sở', false, true, now(), now())
ON CONFLICT (code) DO NOTHING;

INSERT INTO subscription_plan_entitlements(plan_version_id, permission_code)
SELECT v.id, 'reporting.analytics.read'
FROM subscription_plan_versions v
WHERE v.plan_code = 'OPERATIONS_INSIGHTS' AND v.is_current
ON CONFLICT DO NOTHING;

-- The analytics read the arrivals of a period without a booking: the walk-in and external stays a desk checked in.
-- Existing reservation indexes lead with the room or the booking, so these reads would scan the whole accommodation.
CREATE INDEX reservations_desk_arrivals ON reservations (accommodation_id, checked_in_at)
    WHERE booking_id IS NULL AND stay_kind IN ('WALK_IN', 'EXTERNAL') AND checked_in_at IS NOT NULL;

-- The same read lists the guests of those stays by reservation, as `guest_common_booking` lists them by booking.
CREATE INDEX guest_common_reservation ON guest_common (reservation_id) WHERE reservation_id IS NOT NULL;
