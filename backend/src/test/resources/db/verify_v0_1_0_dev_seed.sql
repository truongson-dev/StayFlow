-- Fresh disposable database only: run immediately after the development seed (and again after a rerun).
-- The seed is catalog only; these assertions do not reset or repair data.
-- Database-wide checks leave out stayflow-demo-hotel: from v0.1.3 the migration chain itself seeds the Apple review demo
-- tenant, with a little activity, before any development seed runs (DatabaseScriptsPostgresTest checks it apart).
BEGIN;
CREATE FUNCTION pg_temp.assert_true(actual boolean, message text) RETURNS void
LANGUAGE plpgsql AS $$ BEGIN
    IF actual IS DISTINCT FROM true THEN RAISE EXCEPTION 'Assertion failed: %', message; END IF;
END $$;

SELECT pg_temp.assert_true((SELECT count(*)=3 FROM accommodation_owner WHERE id IN ('dev-owner-a','dev-owner-b','dev-owner-c')), 'three fixture owners');
SELECT pg_temp.assert_true((SELECT count(*)=3 FROM accommodation_owner WHERE id IN ('dev-owner-a','dev-owner-b','dev-owner-c') AND phone ~ '^0[0-9]{9}$'), 'every fixture owner has a mobile number');
SELECT pg_temp.assert_true((SELECT count(*)=3 FROM accommodations WHERE id IN ('dev-hotel-a','dev-hotel-b','dev-hotel-c') AND address IS NOT NULL AND hotline ~ '^0[0-9]{9,10}$' AND email LIKE 'datphong@%.diid.vn'), 'every fixture hotel has contact details');
SELECT pg_temp.assert_true((SELECT count(*)=3 FROM accommodations WHERE id IN ('dev-hotel-a','dev-hotel-b','dev-hotel-c')), 'three fixture accommodations');
SELECT pg_temp.assert_true((SELECT address IS NOT NULL AND hotline ~ '^0[0-9]{9,10}$' AND email='datphong@songhan.diid.vn'
 FROM accommodations WHERE id='dev-hotel-a'), 'A has a contact profile on a StayFlow-controlled domain');

SELECT pg_temp.assert_true((SELECT count(*)=2 FROM agency_accounts WHERE id IN ('dev-agency-a','dev-agency-b') AND is_active), 'two active fixture agencies');
SELECT pg_temp.assert_true((SELECT count(*)=2 FROM agency_accounts WHERE id IN ('dev-agency-a','dev-agency-b') AND phone ~ '^0[0-9]{9,10}$'), 'every fixture agency has an office line');
SELECT pg_temp.assert_true((SELECT name='Hoàng Đức Duy' AND phone ~ '^0[0-9]{9}$' FROM admins WHERE id='dev-admin'), 'the fixture Admin has a name and a mobile number');
SELECT pg_temp.assert_true((SELECT count(*)=3 FROM accommodations WHERE
 (id IN ('dev-hotel-a','dev-hotel-c') AND agency_id='dev-agency-a') OR
 (id='dev-hotel-b' AND agency_id='dev-agency-b')), 'fixture agency assignments');

-- A, B and C start with the three default channels a hotel created through the API gets (R7-android-25); none joined yet.
SELECT pg_temp.assert_true((SELECT count(*)=3 FROM (
    SELECT accommodation_id FROM communication_channels
    WHERE request_id IS NULL AND is_active AND NOT is_voice_open AND created_by_staff_id IS NULL
    GROUP BY accommodation_id
    HAVING array_agg(name ORDER BY sort_order)=ARRAY['Lễ tân','Buồng phòng','Toàn khách sạn']
) AS seeded WHERE accommodation_id IN ('dev-hotel-a','dev-hotel-b','dev-hotel-c')), 'A, B and C have the three default channels');
SELECT pg_temp.assert_true((SELECT count(*)=9 FROM communication_channels WHERE accommodation_id<>'stayflow-demo-hotel'),
 'no channel besides the defaults of A, B and C');

-- Catalog only: every operational record comes from the real API (tests or the development replay runner).
DO $$
DECLARE operational text; row_count bigint;
BEGIN
    FOREACH operational IN ARRAY ARRAY['reservations','reservation_pms_stays','bookings','booking_history',
        'booking_checkouts','voucher_redemptions','guests','guest_common','guest_sensitive','guest_checkin_groups','folios',
        'folio_charges','payments','cash_shifts','cash_entries','inventory_documents','inventory_document_lines',
        'inventory_movements','service_orders','service_order_items','debts','debt_settlements','einvoices','einvoice_lines',
        'requests','request_activities','request_attachments','communication_messages',
        'communication_channel_memberships','notifications','owner_notifications','staff_work_shifts','staff_activities',
        'room_out_of_order_periods','support_tickets','support_ticket_messages','support_trial_requests','admin_notifications',
        'diflow_outbox'] LOOP
        IF EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema=current_schema()
                   AND table_name=operational AND column_name='accommodation_id') THEN
            EXECUTE format('SELECT count(*) FROM %I WHERE accommodation_id<>$1', operational) INTO row_count
                USING 'stayflow-demo-hotel';
        ELSE
            EXECUTE format('SELECT count(*) FROM %I', operational) INTO row_count;
        END IF;
        PERFORM pg_temp.assert_true(row_count=0, 'no seeded operational rows in ' || operational);
    END LOOP;
END $$;

DO $$
DECLARE suffix text; scope text; expected_floors integer; expected_staff integer; scoped_table text; row_count bigint;
BEGIN
    FOREACH suffix IN ARRAY ARRAY['a','b'] LOOP
        scope := 'dev-hotel-' || suffix;
        expected_floors := CASE WHEN suffix='a' THEN 3 ELSE 2 END;
        -- A adds a second receptionist, two housekeepers, an accountant and a storekeeper.
        expected_staff := CASE WHEN suffix='a' THEN 8 ELSE 3 END;
        PERFORM pg_temp.assert_true((SELECT count(*)=expected_floors FROM floors WHERE accommodation_id=scope), scope || ' floor count');
        PERFORM pg_temp.assert_true((SELECT count(*)=expected_floors*10 FROM rooms WHERE accommodation_id=scope), scope || ' room count');
        PERFORM pg_temp.assert_true((SELECT array_agg(code ORDER BY code)=ARRAY['DOUBLE','SINGLE','SUITE'] FROM room_types WHERE accommodation_id=scope), scope || ' room types');
        PERFORM pg_temp.assert_true((SELECT array_agg(code ORDER BY code)=ARRAY['DIRTY','MAINTENANCE','OCCUPIED','READY'] FROM room_statuses WHERE accommodation_id=scope), scope || ' four statuses');
        PERFORM pg_temp.assert_true((SELECT count(*)=expected_staff FROM accommodation_staffs WHERE accommodation_id=scope AND is_active), scope || ' staff count');
        PERFORM pg_temp.assert_true((SELECT count(*)=expected_staff FROM auth_staff_credentials WHERE accommodation_id=scope), scope || ' staff credentials');
        PERFORM pg_temp.assert_true(NOT EXISTS (
            SELECT 1 FROM rooms r JOIN room_statuses s ON s.id=r.room_status_id
            WHERE r.accommodation_id=scope AND s.code<>'READY'
        ), scope || ' every room starts READY');
        PERFORM pg_temp.assert_true(NOT EXISTS (
            SELECT 1 FROM floors f JOIN rooms r ON r.floor_id=f.id JOIN room_types t ON t.id=r.room_type_id
            WHERE f.accommodation_id=scope GROUP BY f.id
            HAVING count(*)<>10 OR count(*) FILTER (WHERE t.code='DOUBLE')<>4 OR count(*) FILTER (WHERE t.code='SINGLE')<>3
                OR count(*) FILTER (WHERE t.code='SUITE')<>3
        ), scope || ' diverse room types per floor');
        PERFORM pg_temp.assert_true(EXISTS (
            SELECT 1 FROM rooms r WHERE r.id='dev-room-' || suffix AND r.code='101' AND r.floor_id='dev-floor-' || suffix
              AND r.room_type_id='dev-room-type-' || suffix AND r.room_status_id='dev-room-status-' || suffix
        ), scope || ' preserved first-floor DOUBLE READY room 101 IDs');
    END LOOP;
    -- The onboarding tenant holds exactly what creating a hotel through the product provisions and no operational data.
    -- DatabaseScriptsPostgresTest compares those rows with the Kotlin defaults; a new per-hotel table is empty here until
    -- it is listed, so forgetting one fails loudly.
    FOR scoped_table IN SELECT table_name FROM information_schema.columns
        WHERE table_schema=current_schema() AND column_name='accommodation_id'
    LOOP
        EXECUTE format('SELECT count(*) FROM %I WHERE accommodation_id=$1', scoped_table) INTO row_count USING 'dev-hotel-c';
        PERFORM pg_temp.assert_true(row_count=CASE scoped_table
            WHEN 'room_statuses' THEN 4
            WHEN 'communication_channels' THEN 3
            WHEN 'finance_business_days' THEN 1
            WHEN 'agency_client_assignments' THEN 1
            WHEN 'subscription_properties' THEN 1
            ELSE 0 END, 'C provisioning rows in ' || scoped_table);
    END LOOP;
END $$;

SELECT pg_temp.assert_true(NOT EXISTS (
    SELECT 1 FROM rooms r JOIN floors f ON f.id=r.floor_id JOIN room_types t ON t.id=r.room_type_id
    JOIN room_statuses s ON s.id=r.room_status_id
    WHERE r.accommodation_id IN ('dev-hotel-a','dev-hotel-b')
      AND (r.accommodation_id<>f.accommodation_id OR r.accommodation_id<>t.accommodation_id OR r.accommodation_id<>s.accommodation_id)
), 'room catalog references stay in the same accommodation');

-- ---------------------------------------------------------------- native PMS catalog (hotel A)
SELECT pg_temp.assert_true((SELECT pms_profile_id='StayFlow' AND time_zone='Asia/Ho_Chi_Minh' FROM accommodations WHERE id='dev-hotel-a'), 'A runs StayFlow natively');
SELECT pg_temp.assert_true((SELECT pms_profile_id='EXTERNAL' FROM accommodations WHERE id='dev-hotel-b'), 'B runs an external PMS');
SELECT pg_temp.assert_true((SELECT count(*)=2 FROM accommodation_staffs s JOIN auth_staff_credentials c ON c.staff_id=s.id
 WHERE s.accommodation_id='dev-hotel-a' AND s.is_active AND s.email IN ('ha.bui@songhan.diid.vn','huy.nguyen@songhan.diid.vn')), 'A back-office accounts');
SELECT pg_temp.assert_true(NOT EXISTS (
 SELECT 1 FROM authorization_staff_roles r
 WHERE r.accommodation_id IN ('dev-hotel-a','dev-hotel-b')
   AND (EXISTS (SELECT permission_code FROM authorization_role_template_permissions t WHERE t.role_code=r.role_code
                EXCEPT SELECT permission_code FROM authorization_staff_permissions p WHERE p.staff_id=r.staff_id)
     OR EXISTS (SELECT permission_code FROM authorization_staff_permissions p WHERE p.staff_id=r.staff_id
                EXCEPT SELECT permission_code FROM authorization_role_template_permissions t WHERE t.role_code=r.role_code))
), 'every seeded staff grant equals its role template snapshot');
SELECT pg_temp.assert_true((SELECT count(*)=8 FROM accommodation_staffs s
 JOIN authorization_changes c ON c.target_staff_id=s.id AND c.id=s.id || '-initial-access' AND c.action='INITIALIZE_ACCESS'
 WHERE s.accommodation_id='dev-hotel-a'), 'every A staff account has its initial access record');
SELECT pg_temp.assert_true((SELECT array_agg(r.role_code ORDER BY r.role_code)=ARRAY['housekeeper','housekeeper','housekeeper','receptionist','receptionist']
 FROM authorization_staff_roles r JOIN accommodation_staffs s ON s.id=r.staff_id
 WHERE s.accommodation_id='dev-hotel-a' AND r.role_code IN ('housekeeper','receptionist')), 'A front desk and housekeeping crew');
SELECT pg_temp.assert_true((SELECT array_agg(role_code ORDER BY role_code)=ARRAY['accountant','storekeeper'] FROM authorization_staff_roles
 WHERE staff_id IN ('dev-accountant-a','dev-storekeeper-a')), 'back-office roles');

DO $$
DECLARE pms_table text; row_count bigint;
BEGIN
    FOREACH pms_table IN ARRAY ARRAY['room_type_rates','seasonal_price_rules','vouchers','suppliers','catalog_items',
        'internal_items','business_policies'] LOOP
        EXECUTE format('SELECT count(*) FROM %I WHERE accommodation_id=$1', pms_table) INTO row_count USING 'dev-hotel-b';
        PERFORM pg_temp.assert_true(row_count=0, 'B has no PMS data in ' || pms_table);
    END LOOP;
END $$;

SELECT pg_temp.assert_true((SELECT count(*)=1 FROM business_policies WHERE accommodation_id='dev-hotel-a'
 AND key='tax.vat' AND value='{"enabled": true, "percent": 8}'::jsonb)
 AND (SELECT count(*)=1 FROM business_policies WHERE accommodation_id='dev-hotel-a' AND key='einvoice.config'
  AND value->>'issueMode'='MANUAL_DRAFT' AND value->>'sellerTaxCode' ~ '^99[0-9]{8}$' AND value->>'sellerName'<>''
  AND value->>'serial' ~ '^1C[0-9]{2}T[A-Z]{2}$')
 AND (SELECT count(*)=2 FROM business_policies WHERE accommodation_id='dev-hotel-a'),
 'A overrides only tax.vat and its e-invoice seller (fictional MST with the unassigned 99 prefix)');
SELECT pg_temp.assert_true((SELECT count(*)=3 FROM room_type_rates r JOIN room_types t ON t.id=r.room_type_id AND t.accommodation_id=r.accommodation_id
 WHERE r.accommodation_id='dev-hotel-a'), 'one rate per A room type');
SELECT pg_temp.assert_true((SELECT count(*)=1 FROM seasonal_price_rules WHERE accommodation_id='dev-hotel-a' AND is_active), 'one A season');
SELECT pg_temp.assert_true((SELECT count(*)=1 FROM vouchers WHERE accommodation_id='dev-hotel-a' AND type='PERCENT' AND is_active
 AND valid_from<=CURRENT_TIMESTAMP AND valid_to>CURRENT_TIMESTAMP), 'one active percent voucher');
SELECT pg_temp.assert_true((SELECT count(*)=1 FROM vouchers WHERE accommodation_id='dev-hotel-a' AND valid_to<CURRENT_TIMESTAMP), 'one expired voucher');
SELECT pg_temp.assert_true(NOT EXISTS (SELECT 1 FROM vouchers WHERE used_count<>0 OR version<>0), 'no voucher is redeemed yet');

SELECT pg_temp.assert_true((SELECT count(*)=2 FROM suppliers WHERE accommodation_id='dev-hotel-a'
 AND code ~ '^NCC[0-9]{2}-[0-9]{4,}$' AND tax_code ~ '^99[0-9]{8}$'), 'two fictional suppliers with an unassigned MST prefix');
SELECT pg_temp.assert_true(NOT EXISTS (SELECT 1 FROM catalog_items WHERE accommodation_id='dev-hotel-a' AND code !~ '^MH[0-9]{2}-[0-9]{4,}$')
 AND (SELECT count(DISTINCT type)=2 FROM catalog_items WHERE accommodation_id='dev-hotel-a')
 AND (SELECT array_agg(code ORDER BY code)=ARRAY['VT26-0001','VT26-0002'] FROM internal_items WHERE accommodation_id='dev-hotel-a'),
 'goods, service and internal items');
SELECT pg_temp.assert_true(NOT EXISTS (SELECT 1 FROM catalog_items WHERE accommodation_id='dev-hotel-a' AND (price*108) % 50000<>0)
 AND (SELECT count(*)>=10 FROM catalog_items WHERE accommodation_id='dev-hotel-a' AND type='GOODS'),
 'ten goods or more, each priced so its 8% VAT price is a round figure');
SELECT pg_temp.assert_true(NOT EXISTS (SELECT 1 FROM accommodation_staffs WHERE id LIKE 'dev-%'
 AND (phone IS NULL OR phone !~ '^0[35789][0-9]{8}$')), 'every fixture staff member has a Vietnamese mobile number');
SELECT pg_temp.assert_true(NOT EXISTS (SELECT 1 FROM catalog_items WHERE stock<>0 AND accommodation_id<>'stayflow-demo-hotel')
 AND NOT EXISTS (SELECT 1 FROM internal_items WHERE stock<>0 AND accommodation_id<>'stayflow-demo-hotel'),
 'every stock starts at zero without movements');
ROLLBACK;
