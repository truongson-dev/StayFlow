-- Admin inbox notices can target a subscription request independently of Support tickets.
-- V0_1_33 has already reached staging in v0.1.16-rc.2 and must remain immutable.
ALTER TABLE admin_notifications ADD COLUMN subscription_request_id text;
ALTER TABLE admin_notifications ADD CONSTRAINT admin_notifications_subscription_request_fk
    FOREIGN KEY (subscription_request_id) REFERENCES subscription_requests(id) ON DELETE RESTRICT NOT VALID;
ALTER TABLE admin_notifications VALIDATE CONSTRAINT admin_notifications_subscription_request_fk;
ALTER TABLE admin_notifications ALTER COLUMN ticket_id DROP NOT NULL;

ALTER TABLE admin_notifications DROP CONSTRAINT admin_notifications_kind_check;
ALTER TABLE admin_notifications ADD CONSTRAINT admin_notifications_kind_check CHECK (kind IN (
    'SUPPORT_TICKET_OPENED', 'SUPPORT_TICKET_TRANSFERRED', 'SUPPORT_TICKET_REPLIED', 'SUBSCRIPTION_REQUEST_FORWARDED'
)) NOT VALID;
ALTER TABLE admin_notifications VALIDATE CONSTRAINT admin_notifications_kind_check;

ALTER TABLE admin_notifications ADD CONSTRAINT admin_notifications_target_check CHECK (
    (kind = 'SUBSCRIPTION_REQUEST_FORWARDED' AND subscription_request_id IS NOT NULL AND ticket_id IS NULL AND accommodation_id IS NULL)
    OR (kind <> 'SUBSCRIPTION_REQUEST_FORWARDED' AND ticket_id IS NOT NULL AND subscription_request_id IS NULL)
) NOT VALID;
ALTER TABLE admin_notifications VALIDATE CONSTRAINT admin_notifications_target_check;

-- Restore the forwarding history of requests sent to Admin before this feature was deployed.
-- Use the live forwarding event key so retries cannot replace a notice or reset its read state.
WITH forwarded AS (
    SELECT r.id, r.months, r.forwarded_at,
           COALESCE(NULLIF(btrim(agency.name), ''), r.agency_id) AS agency_name,
           COALESCE(plan.name, r.plan_code) AS plan_name,
           COALESCE((
               SELECT string_agg(hotel.name, ' · ' ORDER BY hotel.name)
               FROM subscription_request_properties covered
               JOIN accommodations hotel ON hotel.id = covered.accommodation_id
               WHERE covered.request_id = r.id AND hotel.deleted_at IS NULL
           ), '') AS property_names
    FROM subscription_requests r
    JOIN agency_organizations agency ON agency.id = r.agency_id
    LEFT JOIN subscription_plan_versions plan ON plan.plan_code = r.plan_code AND plan.is_current
    WHERE r.forwarded_at IS NOT NULL
)
INSERT INTO admin_notifications (
    id, admin_id, event_id, kind, title, body, subscription_request_id, params, created_at
)
SELECT gen_random_uuid()::text, recipient.id, 'subscription-request:' || request.id || ':forwarded',
       'SUBSCRIPTION_REQUEST_FORWARDED', 'Agency đã chuyển yêu cầu gói StayFlow',
       left(request.agency_name || ': ' || request.property_names || ' · ' || request.plan_name ||
            ' · ' || request.months || ' tháng. Chờ ADMIN xét duyệt và kích hoạt.', 1000),
       request.id,
       jsonb_build_object('agencyName', request.agency_name, 'propertyNames', request.property_names,
                          'planName', request.plan_name, 'months', request.months),
       request.forwarded_at
FROM forwarded request
CROSS JOIN admins recipient
WHERE recipient.is_active
ON CONFLICT (event_id, admin_id) DO NOTHING;
