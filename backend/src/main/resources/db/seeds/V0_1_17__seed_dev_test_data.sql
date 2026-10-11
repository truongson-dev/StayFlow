-- StayFlow: DEVELOPMENT/TEST ONLY (automatic in development Compose). Never included in Flyway migration locations.
-- Run after all current migrations against a disposable development/test database.
-- Password for every account below: DevStaff-2026! (Spring Security 5.8 PBKDF2 SHA-256).
-- Catalog only: accounts, hotels, rooms, prices, suppliers, items and each set-up hotel's default channels. No stay,
-- booking, guest, task, chat message, notification, cash, stock movement, e-invoice or support ticket is seeded;
-- tests and the development replay runner create those through the real API, so every operational row has a
-- consistent history.
-- Fixed IDs and ON CONFLICT DO NOTHING preserve existing rows on rerun.
-- Catalog rows date from 28 days before the seed run: the development replay reaches at most 21 days back
-- (7-day business-date offset + 14 history days), so the hotels are set up shortly before their first replayed stay.
-- Only missing Agency assignments on the three known fixture hotels are backfilled.
-- Logins are Vietnamese staff on per-tenant diid.vn subdomains (company-controlled, no mailbox), so nothing reads as test data.
-- Owners: tung.nguyen@songhan.diid.vn / mai.tran@annhien.diid.vn / khoi.le@moclam.diid.vn, each with a mobile number;
-- every hotel has an address, a hotline and a booking mailbox.
-- A: 30 rooms / 3 floors; B: 20 rooms / 2 floors; C: owner + accommodation + what creating a hotel provisions, no rooms.
-- Every seeded room is READY.
-- Per floor: DOUBLE 4, SINGLE 3, SUITE 3; statuses READY/OCCUPIED/DIRTY/MAINTENANCE exist for the runtime to use.
-- Staff per scope dev-hotel-a/b: a manager, a receptionist and a housekeeper (IDs dev-<role>-a/b);
-- A also has a second receptionist, two more housekeepers, an accountant and a storekeeper.
-- Every staff member has a fictional Vietnamese mobile number (10 digits, carrier prefixes 03/05/07/08/09).
-- Template snapshots are explicit grants; no delegated authority is silently assigned.
-- PMS mode: A runs StayFlow as its native PMS (rates, vouchers, suppliers and items below);
-- B runs the external PMS mode for contrast (its stays come from that PMS, so the desk registers Guest QR
-- stays directly); C chooses no PMS and therefore runs StayFlow natively by the column default, with no catalog.
-- Supplier names and tax codes are fictional (format-valid MST with the unassigned 99 prefix).
BEGIN;

-- Serialize concurrent invocations in this database; all writes commit together.
SELECT pg_advisory_xact_lock(728410, 1);

-- One login identity per email carries the development password; Owner, Staff and Agency accounts link to it.
CREATE TEMP TABLE dev_password ON COMMIT DROP AS SELECT 'd104bec7331288ca2b167fd0a949eed18068e6230cb6f5d139864d90f8b2c7380d20bc487b6c961e531bf7796e3d7376'::text AS hash;

-- Local development Admin; production bootstrap remains an explicit operational action.
INSERT INTO admins(id,name,email,password_hash,phone,role,is_active,created_at,updated_at)
VALUES ('dev-admin','Hoàng Đức Duy','duy.hoang@ops.diid.vn','d104bec7331288ca2b167fd0a949eed18068e6230cb6f5d139864d90f8b2c7380d20bc487b6c961e531bf7796e3d7376','0903417258','ADMIN',true,(date_trunc('day',CURRENT_TIMESTAMP) - interval '28 days'),(date_trunc('day',CURRENT_TIMESTAMP) - interval '28 days'))
ON CONFLICT DO NOTHING;

-- Two Agency fixtures: A manages hotels A/C; B manages hotel B. Each has its office line (R7-12).
INSERT INTO agency_accounts(id,name,email,phone,is_active,created_at,updated_at)
SELECT 'dev-agency-' || scope, CASE scope WHEN 'a' THEN 'Miền Trung Hospitality' ELSE 'An Việt Hotel Solutions' END,
       CASE scope WHEN 'a' THEN 'lienhe@mientrung.diid.vn' ELSE 'lienhe@anviet.diid.vn' END,
       CASE scope WHEN 'a' THEN '02363829416' ELSE '02363746285' END, true, (date_trunc('day',CURRENT_TIMESTAMP) - interval '28 days'), (date_trunc('day',CURRENT_TIMESTAMP) - interval '28 days')
FROM (VALUES ('a'),('b')) AS agencies(scope)
ON CONFLICT DO NOTHING;
INSERT INTO auth_login_identities(id,email,password_hash,created_at,updated_at)
SELECT gen_random_uuid()::text, lower(btrim(a.email)), (SELECT hash FROM dev_password), a.created_at, a.created_at
FROM agency_accounts a WHERE a.id IN ('dev-agency-a','dev-agency-b') ON CONFLICT DO NOTHING;
INSERT INTO auth_agency_credentials(agency_account_id,login_identity_id,created_at,updated_at)
SELECT a.id, i.id, a.created_at, a.created_at
FROM agency_accounts a JOIN auth_login_identities i ON i.email = lower(btrim(a.email))
WHERE a.id IN ('dev-agency-a','dev-agency-b') ON CONFLICT DO NOTHING;

INSERT INTO auth_login_identities(id,email,password_hash,created_at,updated_at) VALUES (gen_random_uuid()::text,'tung.nguyen@songhan.diid.vn',(SELECT hash FROM dev_password),(date_trunc('day',CURRENT_TIMESTAMP) - interval '28 days'),(date_trunc('day',CURRENT_TIMESTAMP) - interval '28 days')) ON CONFLICT DO NOTHING;
INSERT INTO accommodation_owner(id,email,login_identity_id,name,phone,is_active,created_at,updated_at) VALUES ('dev-owner-a','tung.nguyen@songhan.diid.vn',(SELECT id FROM auth_login_identities WHERE email='tung.nguyen@songhan.diid.vn'),'Nguyễn Thanh Tùng','0905284716',true,(date_trunc('day',CURRENT_TIMESTAMP) - interval '28 days'),(date_trunc('day',CURRENT_TIMESTAMP) - interval '28 days')) ON CONFLICT DO NOTHING;
-- Agency organizations must exist before accommodations reference them on 0.1.11+.
DO $$ BEGIN
    IF to_regclass('agency_organizations') IS NOT NULL THEN
-- Agency organizations are reference identities, not operational activity.
INSERT INTO agency_organizations(id,name,is_active,created_at,updated_at,email,phone)
SELECT id,name,is_active,created_at,updated_at,email,phone FROM agency_accounts
WHERE id IN ('dev-agency-a','dev-agency-b')
ON CONFLICT (id) DO NOTHING;
INSERT INTO agency_memberships(id,organization_id,account_id,is_administrator,joined_at,role_code)
SELECT 'legacy:' || a.id,a.id,a.id,true,a.created_at,'ADMINISTRATOR' FROM agency_accounts a
WHERE a.id IN ('dev-agency-a','dev-agency-b')
AND NOT EXISTS (SELECT 1 FROM agency_memberships m WHERE m.account_id=a.id)
ON CONFLICT DO NOTHING;
    END IF;
END $$;

INSERT INTO accommodations(id,agency_id,owner_id,name,code,type,address,hotline,email,status,time_zone,pms_profile_id,created_at,updated_at) VALUES ('dev-hotel-a','dev-agency-a','dev-owner-a','Sông Hàn Boutique','SONGHAN','hotel','68 Bạch Đằng, P. Hải Châu, TP. Đà Nẵng','02363555068','datphong@songhan.diid.vn','active','Asia/Ho_Chi_Minh','StayFlow',(date_trunc('day',CURRENT_TIMESTAMP) - interval '28 days'),(date_trunc('day',CURRENT_TIMESTAMP) - interval '28 days')) ON CONFLICT DO NOTHING;
INSERT INTO accommodation_staffs(id,accommodation_id,email,name,phone,is_active,created_at,updated_at) VALUES ('dev-manager-a','dev-hotel-a','huong.pham@songhan.diid.vn','Phạm Thu Hương','0905318264',true,(date_trunc('day',CURRENT_TIMESTAMP) - interval '28 days'),(date_trunc('day',CURRENT_TIMESTAMP) - interval '28 days')) ON CONFLICT DO NOTHING;
INSERT INTO auth_login_identities(id,email,password_hash,created_at,updated_at)
SELECT gen_random_uuid()::text, lower(btrim(email)), (SELECT hash FROM dev_password), (date_trunc('day',CURRENT_TIMESTAMP) - interval '28 days'), (date_trunc('day',CURRENT_TIMESTAMP) - interval '28 days') FROM accommodation_staffs WHERE id='dev-manager-a' ON CONFLICT DO NOTHING;
INSERT INTO auth_staff_credentials(staff_id,accommodation_id,login_identity_id,created_at,updated_at)
SELECT s.id,s.accommodation_id,i.id,(date_trunc('day',CURRENT_TIMESTAMP) - interval '28 days'),(date_trunc('day',CURRENT_TIMESTAMP) - interval '28 days') FROM accommodation_staffs s JOIN auth_login_identities i ON i.email = lower(btrim(s.email)) WHERE s.id='dev-manager-a' ON CONFLICT DO NOTHING;
INSERT INTO authorization_staff_access(staff_id,accommodation_id,revision,created_at,updated_at) VALUES ('dev-manager-a','dev-hotel-a',1,(date_trunc('day',CURRENT_TIMESTAMP) - interval '28 days'),(date_trunc('day',CURRENT_TIMESTAMP) - interval '28 days')) ON CONFLICT DO NOTHING;
INSERT INTO authorization_staff_roles(staff_id,accommodation_id,role_code) SELECT 'dev-manager-a','dev-hotel-a','manager' WHERE NOT EXISTS (SELECT 1 FROM authorization_changes WHERE id='dev-manager-a-initial-access') ON CONFLICT DO NOTHING;
INSERT INTO authorization_staff_permissions(staff_id,accommodation_id,permission_code) SELECT 'dev-manager-a','dev-hotel-a',permission_code FROM authorization_role_template_permissions WHERE role_code='manager' AND NOT EXISTS (SELECT 1 FROM authorization_changes WHERE id='dev-manager-a-initial-access') ON CONFLICT DO NOTHING;
INSERT INTO authorization_changes(id,accommodation_id,target_staff_id,actor_type,actor_id,action,before_state,after_state,revision,occurred_at)
SELECT 'dev-manager-a-initial-access','dev-hotel-a','dev-manager-a','OWNER','dev-owner-a','INITIALIZE_ACCESS',
 '{"role_codes":[],"permission_codes":[],"delegatable_permission_codes":[]}'::jsonb,
 jsonb_build_object('role_codes',jsonb_build_array('manager'),'permission_codes',coalesce((SELECT jsonb_agg(permission_code ORDER BY permission_code) FROM authorization_staff_permissions WHERE staff_id='dev-manager-a'),'[]'::jsonb),'delegatable_permission_codes','[]'::jsonb),1,(date_trunc('day',CURRENT_TIMESTAMP) - interval '28 days')
WHERE NOT EXISTS (SELECT 1 FROM authorization_changes WHERE id='dev-manager-a-initial-access') ON CONFLICT DO NOTHING;
INSERT INTO accommodation_staffs(id,accommodation_id,email,name,phone,is_active,created_at,updated_at) VALUES ('dev-receptionist-a','dev-hotel-a','thu.tran@songhan.diid.vn','Trần Minh Thư','0935472816',true,(date_trunc('day',CURRENT_TIMESTAMP) - interval '28 days'),(date_trunc('day',CURRENT_TIMESTAMP) - interval '28 days')) ON CONFLICT DO NOTHING;
INSERT INTO auth_login_identities(id,email,password_hash,created_at,updated_at)
SELECT gen_random_uuid()::text, lower(btrim(email)), (SELECT hash FROM dev_password), (date_trunc('day',CURRENT_TIMESTAMP) - interval '28 days'), (date_trunc('day',CURRENT_TIMESTAMP) - interval '28 days') FROM accommodation_staffs WHERE id='dev-receptionist-a' ON CONFLICT DO NOTHING;
INSERT INTO auth_staff_credentials(staff_id,accommodation_id,login_identity_id,created_at,updated_at)
SELECT s.id,s.accommodation_id,i.id,(date_trunc('day',CURRENT_TIMESTAMP) - interval '28 days'),(date_trunc('day',CURRENT_TIMESTAMP) - interval '28 days') FROM accommodation_staffs s JOIN auth_login_identities i ON i.email = lower(btrim(s.email)) WHERE s.id='dev-receptionist-a' ON CONFLICT DO NOTHING;
INSERT INTO authorization_staff_access(staff_id,accommodation_id,revision,created_at,updated_at) VALUES ('dev-receptionist-a','dev-hotel-a',1,(date_trunc('day',CURRENT_TIMESTAMP) - interval '28 days'),(date_trunc('day',CURRENT_TIMESTAMP) - interval '28 days')) ON CONFLICT DO NOTHING;
INSERT INTO authorization_staff_roles(staff_id,accommodation_id,role_code) SELECT 'dev-receptionist-a','dev-hotel-a','receptionist' WHERE NOT EXISTS (SELECT 1 FROM authorization_changes WHERE id='dev-receptionist-a-initial-access') ON CONFLICT DO NOTHING;
INSERT INTO authorization_staff_permissions(staff_id,accommodation_id,permission_code) SELECT 'dev-receptionist-a','dev-hotel-a',permission_code FROM authorization_role_template_permissions WHERE role_code='receptionist' AND NOT EXISTS (SELECT 1 FROM authorization_changes WHERE id='dev-receptionist-a-initial-access') ON CONFLICT DO NOTHING;
INSERT INTO authorization_changes(id,accommodation_id,target_staff_id,actor_type,actor_id,action,before_state,after_state,revision,occurred_at)
SELECT 'dev-receptionist-a-initial-access','dev-hotel-a','dev-receptionist-a','OWNER','dev-owner-a','INITIALIZE_ACCESS',
 '{"role_codes":[],"permission_codes":[],"delegatable_permission_codes":[]}'::jsonb,
 jsonb_build_object('role_codes',jsonb_build_array('receptionist'),'permission_codes',coalesce((SELECT jsonb_agg(permission_code ORDER BY permission_code) FROM authorization_staff_permissions WHERE staff_id='dev-receptionist-a'),'[]'::jsonb),'delegatable_permission_codes','[]'::jsonb),1,(date_trunc('day',CURRENT_TIMESTAMP) - interval '28 days')
WHERE NOT EXISTS (SELECT 1 FROM authorization_changes WHERE id='dev-receptionist-a-initial-access') ON CONFLICT DO NOTHING;
INSERT INTO accommodation_staffs(id,accommodation_id,email,name,phone,is_active,created_at,updated_at) VALUES ('dev-housekeeper-a','dev-hotel-a','lan.le@songhan.diid.vn','Lê Thị Lan','0977215348',true,(date_trunc('day',CURRENT_TIMESTAMP) - interval '28 days'),(date_trunc('day',CURRENT_TIMESTAMP) - interval '28 days')) ON CONFLICT DO NOTHING;
INSERT INTO auth_login_identities(id,email,password_hash,created_at,updated_at)
SELECT gen_random_uuid()::text, lower(btrim(email)), (SELECT hash FROM dev_password), (date_trunc('day',CURRENT_TIMESTAMP) - interval '28 days'), (date_trunc('day',CURRENT_TIMESTAMP) - interval '28 days') FROM accommodation_staffs WHERE id='dev-housekeeper-a' ON CONFLICT DO NOTHING;
INSERT INTO auth_staff_credentials(staff_id,accommodation_id,login_identity_id,created_at,updated_at)
SELECT s.id,s.accommodation_id,i.id,(date_trunc('day',CURRENT_TIMESTAMP) - interval '28 days'),(date_trunc('day',CURRENT_TIMESTAMP) - interval '28 days') FROM accommodation_staffs s JOIN auth_login_identities i ON i.email = lower(btrim(s.email)) WHERE s.id='dev-housekeeper-a' ON CONFLICT DO NOTHING;
INSERT INTO authorization_staff_access(staff_id,accommodation_id,revision,created_at,updated_at) VALUES ('dev-housekeeper-a','dev-hotel-a',1,(date_trunc('day',CURRENT_TIMESTAMP) - interval '28 days'),(date_trunc('day',CURRENT_TIMESTAMP) - interval '28 days')) ON CONFLICT DO NOTHING;
INSERT INTO authorization_staff_roles(staff_id,accommodation_id,role_code) SELECT 'dev-housekeeper-a','dev-hotel-a','housekeeper' WHERE NOT EXISTS (SELECT 1 FROM authorization_changes WHERE id='dev-housekeeper-a-initial-access') ON CONFLICT DO NOTHING;
INSERT INTO authorization_staff_permissions(staff_id,accommodation_id,permission_code) SELECT 'dev-housekeeper-a','dev-hotel-a',permission_code FROM authorization_role_template_permissions WHERE role_code='housekeeper' AND NOT EXISTS (SELECT 1 FROM authorization_changes WHERE id='dev-housekeeper-a-initial-access') ON CONFLICT DO NOTHING;
INSERT INTO authorization_changes(id,accommodation_id,target_staff_id,actor_type,actor_id,action,before_state,after_state,revision,occurred_at)
SELECT 'dev-housekeeper-a-initial-access','dev-hotel-a','dev-housekeeper-a','OWNER','dev-owner-a','INITIALIZE_ACCESS',
 '{"role_codes":[],"permission_codes":[],"delegatable_permission_codes":[]}'::jsonb,
 jsonb_build_object('role_codes',jsonb_build_array('housekeeper'),'permission_codes',coalesce((SELECT jsonb_agg(permission_code ORDER BY permission_code) FROM authorization_staff_permissions WHERE staff_id='dev-housekeeper-a'),'[]'::jsonb),'delegatable_permission_codes','[]'::jsonb),1,(date_trunc('day',CURRENT_TIMESTAMP) - interval '28 days')
WHERE NOT EXISTS (SELECT 1 FROM authorization_changes WHERE id='dev-housekeeper-a-initial-access') ON CONFLICT DO NOTHING;
INSERT INTO floors(id,accommodation_id,code,name,sort_order,created_at,updated_at) VALUES ('dev-floor-a','dev-hotel-a','1','Tầng 1',1,(date_trunc('day',CURRENT_TIMESTAMP) - interval '28 days'),(date_trunc('day',CURRENT_TIMESTAMP) - interval '28 days')) ON CONFLICT DO NOTHING;
INSERT INTO room_types(id,accommodation_id,code,name,standard_adult,standard_children,max_adult,max_children,created_at,updated_at) VALUES ('dev-room-type-a','dev-hotel-a','DOUBLE','Deluxe hướng phố',2,0,2,1,(date_trunc('day',CURRENT_TIMESTAMP) - interval '28 days'),(date_trunc('day',CURRENT_TIMESTAMP) - interval '28 days')) ON CONFLICT DO NOTHING;
INSERT INTO auth_login_identities(id,email,password_hash,created_at,updated_at) VALUES (gen_random_uuid()::text,'mai.tran@annhien.diid.vn',(SELECT hash FROM dev_password),(date_trunc('day',CURRENT_TIMESTAMP) - interval '28 days'),(date_trunc('day',CURRENT_TIMESTAMP) - interval '28 days')) ON CONFLICT DO NOTHING;
INSERT INTO accommodation_owner(id,email,login_identity_id,name,phone,is_active,created_at,updated_at) VALUES ('dev-owner-b','mai.tran@annhien.diid.vn',(SELECT id FROM auth_login_identities WHERE email='mai.tran@annhien.diid.vn'),'Trần Ngọc Mai','0913652048',true,(date_trunc('day',CURRENT_TIMESTAMP) - interval '28 days'),(date_trunc('day',CURRENT_TIMESTAMP) - interval '28 days')) ON CONFLICT DO NOTHING;
INSERT INTO accommodations(id,agency_id,owner_id,name,code,type,address,hotline,email,status,pms_profile_id,created_at,updated_at) VALUES ('dev-hotel-b','dev-agency-b','dev-owner-b','An Nhiên Riverside','ANNHIEN','hotel','25 Nguyễn Phúc Chu, P. Hội An, TP. Đà Nẵng','02353861425','datphong@annhien.diid.vn','active','EXTERNAL',(date_trunc('day',CURRENT_TIMESTAMP) - interval '28 days'),(date_trunc('day',CURRENT_TIMESTAMP) - interval '28 days')) ON CONFLICT DO NOTHING;
INSERT INTO accommodation_staffs(id,accommodation_id,email,name,phone,is_active,created_at,updated_at) VALUES ('dev-manager-b','dev-hotel-b','phuc.vo@annhien.diid.vn','Võ Hoàng Phúc','0914627385',true,(date_trunc('day',CURRENT_TIMESTAMP) - interval '28 days'),(date_trunc('day',CURRENT_TIMESTAMP) - interval '28 days')) ON CONFLICT DO NOTHING;
INSERT INTO auth_login_identities(id,email,password_hash,created_at,updated_at)
SELECT gen_random_uuid()::text, lower(btrim(email)), (SELECT hash FROM dev_password), (date_trunc('day',CURRENT_TIMESTAMP) - interval '28 days'), (date_trunc('day',CURRENT_TIMESTAMP) - interval '28 days') FROM accommodation_staffs WHERE id='dev-manager-b' ON CONFLICT DO NOTHING;
INSERT INTO auth_staff_credentials(staff_id,accommodation_id,login_identity_id,created_at,updated_at)
SELECT s.id,s.accommodation_id,i.id,(date_trunc('day',CURRENT_TIMESTAMP) - interval '28 days'),(date_trunc('day',CURRENT_TIMESTAMP) - interval '28 days') FROM accommodation_staffs s JOIN auth_login_identities i ON i.email = lower(btrim(s.email)) WHERE s.id='dev-manager-b' ON CONFLICT DO NOTHING;
INSERT INTO authorization_staff_access(staff_id,accommodation_id,revision,created_at,updated_at) VALUES ('dev-manager-b','dev-hotel-b',1,(date_trunc('day',CURRENT_TIMESTAMP) - interval '28 days'),(date_trunc('day',CURRENT_TIMESTAMP) - interval '28 days')) ON CONFLICT DO NOTHING;
INSERT INTO authorization_staff_roles(staff_id,accommodation_id,role_code) SELECT 'dev-manager-b','dev-hotel-b','manager' WHERE NOT EXISTS (SELECT 1 FROM authorization_changes WHERE id='dev-manager-b-initial-access') ON CONFLICT DO NOTHING;
INSERT INTO authorization_staff_permissions(staff_id,accommodation_id,permission_code) SELECT 'dev-manager-b','dev-hotel-b',permission_code FROM authorization_role_template_permissions WHERE role_code='manager' AND NOT EXISTS (SELECT 1 FROM authorization_changes WHERE id='dev-manager-b-initial-access') ON CONFLICT DO NOTHING;
INSERT INTO authorization_changes(id,accommodation_id,target_staff_id,actor_type,actor_id,action,before_state,after_state,revision,occurred_at)
SELECT 'dev-manager-b-initial-access','dev-hotel-b','dev-manager-b','OWNER','dev-owner-b','INITIALIZE_ACCESS',
 '{"role_codes":[],"permission_codes":[],"delegatable_permission_codes":[]}'::jsonb,
 jsonb_build_object('role_codes',jsonb_build_array('manager'),'permission_codes',coalesce((SELECT jsonb_agg(permission_code ORDER BY permission_code) FROM authorization_staff_permissions WHERE staff_id='dev-manager-b'),'[]'::jsonb),'delegatable_permission_codes','[]'::jsonb),1,(date_trunc('day',CURRENT_TIMESTAMP) - interval '28 days')
WHERE NOT EXISTS (SELECT 1 FROM authorization_changes WHERE id='dev-manager-b-initial-access') ON CONFLICT DO NOTHING;
INSERT INTO accommodation_staffs(id,accommodation_id,email,name,phone,is_active,created_at,updated_at) VALUES ('dev-receptionist-b','dev-hotel-b','yen.nguyen@annhien.diid.vn','Nguyễn Hải Yến','0388164927',true,(date_trunc('day',CURRENT_TIMESTAMP) - interval '28 days'),(date_trunc('day',CURRENT_TIMESTAMP) - interval '28 days')) ON CONFLICT DO NOTHING;
INSERT INTO auth_login_identities(id,email,password_hash,created_at,updated_at)
SELECT gen_random_uuid()::text, lower(btrim(email)), (SELECT hash FROM dev_password), (date_trunc('day',CURRENT_TIMESTAMP) - interval '28 days'), (date_trunc('day',CURRENT_TIMESTAMP) - interval '28 days') FROM accommodation_staffs WHERE id='dev-receptionist-b' ON CONFLICT DO NOTHING;
INSERT INTO auth_staff_credentials(staff_id,accommodation_id,login_identity_id,created_at,updated_at)
SELECT s.id,s.accommodation_id,i.id,(date_trunc('day',CURRENT_TIMESTAMP) - interval '28 days'),(date_trunc('day',CURRENT_TIMESTAMP) - interval '28 days') FROM accommodation_staffs s JOIN auth_login_identities i ON i.email = lower(btrim(s.email)) WHERE s.id='dev-receptionist-b' ON CONFLICT DO NOTHING;
INSERT INTO authorization_staff_access(staff_id,accommodation_id,revision,created_at,updated_at) VALUES ('dev-receptionist-b','dev-hotel-b',1,(date_trunc('day',CURRENT_TIMESTAMP) - interval '28 days'),(date_trunc('day',CURRENT_TIMESTAMP) - interval '28 days')) ON CONFLICT DO NOTHING;
INSERT INTO authorization_staff_roles(staff_id,accommodation_id,role_code) SELECT 'dev-receptionist-b','dev-hotel-b','receptionist' WHERE NOT EXISTS (SELECT 1 FROM authorization_changes WHERE id='dev-receptionist-b-initial-access') ON CONFLICT DO NOTHING;
INSERT INTO authorization_staff_permissions(staff_id,accommodation_id,permission_code) SELECT 'dev-receptionist-b','dev-hotel-b',permission_code FROM authorization_role_template_permissions WHERE role_code='receptionist' AND NOT EXISTS (SELECT 1 FROM authorization_changes WHERE id='dev-receptionist-b-initial-access') ON CONFLICT DO NOTHING;
INSERT INTO authorization_changes(id,accommodation_id,target_staff_id,actor_type,actor_id,action,before_state,after_state,revision,occurred_at)
SELECT 'dev-receptionist-b-initial-access','dev-hotel-b','dev-receptionist-b','OWNER','dev-owner-b','INITIALIZE_ACCESS',
 '{"role_codes":[],"permission_codes":[],"delegatable_permission_codes":[]}'::jsonb,
 jsonb_build_object('role_codes',jsonb_build_array('receptionist'),'permission_codes',coalesce((SELECT jsonb_agg(permission_code ORDER BY permission_code) FROM authorization_staff_permissions WHERE staff_id='dev-receptionist-b'),'[]'::jsonb),'delegatable_permission_codes','[]'::jsonb),1,(date_trunc('day',CURRENT_TIMESTAMP) - interval '28 days')
WHERE NOT EXISTS (SELECT 1 FROM authorization_changes WHERE id='dev-receptionist-b-initial-access') ON CONFLICT DO NOTHING;
INSERT INTO accommodation_staffs(id,accommodation_id,email,name,phone,is_active,created_at,updated_at) VALUES ('dev-housekeeper-b','dev-hotel-b','anh.dang@annhien.diid.vn','Đặng Ngọc Ánh','0762493158',true,(date_trunc('day',CURRENT_TIMESTAMP) - interval '28 days'),(date_trunc('day',CURRENT_TIMESTAMP) - interval '28 days')) ON CONFLICT DO NOTHING;
INSERT INTO auth_login_identities(id,email,password_hash,created_at,updated_at)
SELECT gen_random_uuid()::text, lower(btrim(email)), (SELECT hash FROM dev_password), (date_trunc('day',CURRENT_TIMESTAMP) - interval '28 days'), (date_trunc('day',CURRENT_TIMESTAMP) - interval '28 days') FROM accommodation_staffs WHERE id='dev-housekeeper-b' ON CONFLICT DO NOTHING;
INSERT INTO auth_staff_credentials(staff_id,accommodation_id,login_identity_id,created_at,updated_at)
SELECT s.id,s.accommodation_id,i.id,(date_trunc('day',CURRENT_TIMESTAMP) - interval '28 days'),(date_trunc('day',CURRENT_TIMESTAMP) - interval '28 days') FROM accommodation_staffs s JOIN auth_login_identities i ON i.email = lower(btrim(s.email)) WHERE s.id='dev-housekeeper-b' ON CONFLICT DO NOTHING;
INSERT INTO authorization_staff_access(staff_id,accommodation_id,revision,created_at,updated_at) VALUES ('dev-housekeeper-b','dev-hotel-b',1,(date_trunc('day',CURRENT_TIMESTAMP) - interval '28 days'),(date_trunc('day',CURRENT_TIMESTAMP) - interval '28 days')) ON CONFLICT DO NOTHING;
INSERT INTO authorization_staff_roles(staff_id,accommodation_id,role_code) SELECT 'dev-housekeeper-b','dev-hotel-b','housekeeper' WHERE NOT EXISTS (SELECT 1 FROM authorization_changes WHERE id='dev-housekeeper-b-initial-access') ON CONFLICT DO NOTHING;
INSERT INTO authorization_staff_permissions(staff_id,accommodation_id,permission_code) SELECT 'dev-housekeeper-b','dev-hotel-b',permission_code FROM authorization_role_template_permissions WHERE role_code='housekeeper' AND NOT EXISTS (SELECT 1 FROM authorization_changes WHERE id='dev-housekeeper-b-initial-access') ON CONFLICT DO NOTHING;
INSERT INTO authorization_changes(id,accommodation_id,target_staff_id,actor_type,actor_id,action,before_state,after_state,revision,occurred_at)
SELECT 'dev-housekeeper-b-initial-access','dev-hotel-b','dev-housekeeper-b','OWNER','dev-owner-b','INITIALIZE_ACCESS',
 '{"role_codes":[],"permission_codes":[],"delegatable_permission_codes":[]}'::jsonb,
 jsonb_build_object('role_codes',jsonb_build_array('housekeeper'),'permission_codes',coalesce((SELECT jsonb_agg(permission_code ORDER BY permission_code) FROM authorization_staff_permissions WHERE staff_id='dev-housekeeper-b'),'[]'::jsonb),'delegatable_permission_codes','[]'::jsonb),1,(date_trunc('day',CURRENT_TIMESTAMP) - interval '28 days')
WHERE NOT EXISTS (SELECT 1 FROM authorization_changes WHERE id='dev-housekeeper-b-initial-access') ON CONFLICT DO NOTHING;
INSERT INTO floors(id,accommodation_id,code,name,sort_order,created_at,updated_at) VALUES ('dev-floor-b','dev-hotel-b','1','Tầng 1',1,(date_trunc('day',CURRENT_TIMESTAMP) - interval '28 days'),(date_trunc('day',CURRENT_TIMESTAMP) - interval '28 days')) ON CONFLICT DO NOTHING;
INSERT INTO room_types(id,accommodation_id,code,name,standard_adult,standard_children,max_adult,max_children,created_at,updated_at) VALUES ('dev-room-type-b','dev-hotel-b','DOUBLE','Deluxe hướng phố',2,0,2,1,(date_trunc('day',CURRENT_TIMESTAMP) - interval '28 days'),(date_trunc('day',CURRENT_TIMESTAMP) - interval '28 days')) ON CONFLICT DO NOTHING;

-- Onboarding tenant: exactly what a hotel freshly created through the product has (room statuses, default channels,
-- Agency assignment, first accounting day, subscription cover) and deliberately no floors, room types, rooms, staff or
-- operational fixtures, so QA can set those up from scratch.
INSERT INTO auth_login_identities(id,email,password_hash,created_at,updated_at) VALUES (gen_random_uuid()::text,'khoi.le@moclam.diid.vn',(SELECT hash FROM dev_password),(date_trunc('day',CURRENT_TIMESTAMP) - interval '28 days'),(date_trunc('day',CURRENT_TIMESTAMP) - interval '28 days')) ON CONFLICT DO NOTHING;
INSERT INTO accommodation_owner(id,email,login_identity_id,name,phone,is_active,created_at,updated_at) VALUES ('dev-owner-c','khoi.le@moclam.diid.vn',(SELECT id FROM auth_login_identities WHERE email='khoi.le@moclam.diid.vn'),'Lê Minh Khôi','0935147562',true,(date_trunc('day',CURRENT_TIMESTAMP) - interval '28 days'),(date_trunc('day',CURRENT_TIMESTAMP) - interval '28 days')) ON CONFLICT DO NOTHING;
INSERT INTO accommodations(id,agency_id,owner_id,name,code,type,address,hotline,email,status,created_at,updated_at)
VALUES ('dev-hotel-c','dev-agency-a','dev-owner-c','Mộc Lam Retreat','MOCLAM','hotel','112 Hoàng Sa, P. Sơn Trà, TP. Đà Nẵng','02363844112','datphong@moclam.diid.vn','active',(date_trunc('day',CURRENT_TIMESTAMP) - interval '28 days'),(date_trunc('day',CURRENT_TIMESTAMP) - interval '28 days')) ON CONFLICT DO NOTHING;

-- Keep first-floor, DOUBLE, READY and room 101 IDs used by tests and the replay runner.
INSERT INTO floors(id,accommodation_id,code,name,sort_order,created_at,updated_at)
SELECT 'dev-floor-' || scope || '-' || floor_number, 'dev-hotel-' || scope,
       floor_number::text, 'Tầng ' || floor_number, floor_number, (date_trunc('day',CURRENT_TIMESTAMP) - interval '28 days'), (date_trunc('day',CURRENT_TIMESTAMP) - interval '28 days')
FROM (VALUES ('a',3),('b',2)) AS hotels(scope,floor_count)
CROSS JOIN LATERAL generate_series(2,floor_count) AS floor_number
ON CONFLICT DO NOTHING;

INSERT INTO room_types(id,accommodation_id,code,name,standard_adult,standard_children,max_adult,max_children,created_at,updated_at)
SELECT 'dev-room-type-' || scope || '-' || lower(code), 'dev-hotel-' || scope,
       code, name, adults, children, max_adults, max_children, (date_trunc('day',CURRENT_TIMESTAMP) - interval '28 days'), (date_trunc('day',CURRENT_TIMESTAMP) - interval '28 days')
FROM (VALUES ('a'),('b')) AS hotels(scope)
CROSS JOIN (VALUES ('SINGLE','Superior một người',1,0,1,0),('SUITE','Suite gia đình',2,1,3,2)) AS types(code,name,adults,children,max_adults,max_children)
ON CONFLICT DO NOTHING;

-- Every hotel the product creates starts with these four statuses (Property RoomStatus.defaults), so the seed gives them
-- to A, B and C alike; without them the Console cannot save a room. READY keeps the id dev-room-status-<scope>.
INSERT INTO room_statuses(id,accommodation_id,code,name,sort_order,created_at,updated_at)
SELECT 'dev-room-status-' || scope || CASE WHEN code='READY' THEN '' ELSE '-' || lower(code) END, 'dev-hotel-' || scope,
       code, name, sort_order, (date_trunc('day',CURRENT_TIMESTAMP) - interval '28 days'), (date_trunc('day',CURRENT_TIMESTAMP) - interval '28 days')
FROM (VALUES ('a'),('b'),('c')) AS hotels(scope)
CROSS JOIN (VALUES ('READY','Sẵn sàng',0),('OCCUPIED','Đang ở',1),('DIRTY','Chưa dọn',2),('MAINTENANCE','Bảo trì',3)) AS statuses(code,name,sort_order)
ON CONFLICT DO NOTHING;

-- Only newly inserted OCCUPIED rooms receive new stays; reruns never reopen existing rooms/stays.
-- Every room starts READY with no stay; occupancy, cleaning and maintenance come from real operations.
INSERT INTO rooms(id,accommodation_id,code,room_type_id,floor_id,room_status_id,created_at,updated_at)
SELECT 'dev-room-' || scope || CASE WHEN code='101' THEN '' ELSE '-' || code END,
       'dev-hotel-' || scope, code,
       'dev-room-type-' || scope || CASE WHEN room_number % 3=1 THEN '' WHEN room_number % 3=2 THEN '-single' ELSE '-suite' END,
       'dev-floor-' || scope || CASE WHEN floor_number=1 THEN '' ELSE '-' || floor_number END,
       'dev-room-status-' || scope,
       (date_trunc('day',CURRENT_TIMESTAMP) - interval '28 days'),(date_trunc('day',CURRENT_TIMESTAMP) - interval '28 days')
FROM (
    SELECT scope, floor_number, room_number, (floor_number * 100 + room_number)::text AS code
    FROM (VALUES ('a',3),('b',2)) AS hotels(scope,floor_count)
    CROSS JOIN LATERAL generate_series(1,floor_count) AS floor_number
    CROSS JOIN generate_series(1,10) AS room_number
) AS room_plan
ON CONFLICT DO NOTHING;

-- Bind only known legacy fixtures that have no Agency yet; preserve later reassignment.
UPDATE accommodations AS hotel SET agency_id = fixture.agency_id
FROM (VALUES ('dev-hotel-a','dev-agency-a'),('dev-hotel-b','dev-agency-b'),('dev-hotel-c','dev-agency-a')) AS fixture(id,agency_id)
WHERE hotel.id=fixture.id AND hotel.agency_id IS NULL AND hotel.deleted_at IS NULL;

-- The rest of what creating a hotel through the API records (Property CreateAccommodationService); the seed inserts the
-- hotels directly, so it adds it. Nothing here is operational history.
-- The creating Agency member consults the new client, and the Agency logs the acquisition (Agency
-- AgencyClientLifecycleService.acquired). Only a hotel without a current CONSULTING assignment gets one, so a reassignment
-- made in the Console survives a rerun; the activity row is written only together with the assignment. The dev Agencies
-- are single-member (organization, account and legacy membership share the Agency id).
WITH assigned AS (
 INSERT INTO agency_client_assignments(id,organization_id,membership_id,accommodation_id,responsibility,assigned_by_membership_id,starts_at)
 SELECT 'dev-assignment-' || substr(a.id,11), a.agency_id, m.id, a.id, 'CONSULTING', m.id, a.created_at
 FROM accommodations a
 JOIN agency_memberships m ON m.organization_id=a.agency_id AND m.account_id=a.agency_id AND m.ended_at IS NULL
 WHERE a.id IN ('dev-hotel-a','dev-hotel-b','dev-hotel-c')
 ON CONFLICT DO NOTHING RETURNING id,organization_id,accommodation_id,starts_at
)
INSERT INTO agency_activity_events(id,organization_id,actor_account_id,action,target_id,occurred_at)
SELECT 'dev-agency-activity-' || substr(accommodation_id,11), organization_id, organization_id, 'CLIENT_ACQUIRED', accommodation_id, starts_at
FROM assigned
ON CONFLICT DO NOTHING;

-- A native hotel opens its first accounting day at creation (Property business-day initialisation) on the date the
-- default 06:00 business-day close gives (Configuration CashShiftModeValue.DEFAULT). Only C gets it: A's days belong to
-- the replay that posts its history (the staging operations seed refuses a hotel that already has days), and B, on an
-- external PMS, never posts money.
INSERT INTO finance_business_days(id,accommodation_id,business_date,opened_at)
SELECT 'dev-business-day-c', a.id, ((CURRENT_TIMESTAMP AT TIME ZONE a.time_zone) - interval '6 hours')::date, CURRENT_TIMESTAMP
FROM accommodations a
WHERE a.id='dev-hotel-c' AND a.pms_profile_id='StayFlow'
AND NOT EXISTS (SELECT 1 FROM finance_business_days d WHERE d.accommodation_id=a.id)
ON CONFLICT DO NOTHING;

-- Seed access roots without overwriting grants already managed through Console.
INSERT INTO admin_account_access(account_id,admin_id,created_at,updated_at)
SELECT 'admin:'||id,id,CURRENT_TIMESTAMP,CURRENT_TIMESTAMP FROM admins ON CONFLICT DO NOTHING;
WITH initialized AS (
 INSERT INTO admin_account_access(account_id,agency_id,created_at,updated_at)
 SELECT 'agency:'||id,id,CURRENT_TIMESTAMP,CURRENT_TIMESTAMP FROM agency_accounts
 WHERE id IN ('dev-agency-a','dev-agency-b')
 ON CONFLICT DO NOTHING RETURNING account_id
)
INSERT INTO admin_account_permissions
SELECT a.account_id,p.permission_code FROM initialized a CROSS JOIN admin_permission_template_permissions p
WHERE p.template_code=CASE WHEN EXISTS (SELECT 1 FROM admin_permission_templates WHERE code='AGENCY_ADMINISTRATOR')
 THEN 'AGENCY_ADMINISTRATOR' ELSE 'AGENCY_STANDARD' END ON CONFLICT DO NOTHING;

-- ================================================================ native PMS catalog (hotel A only)
-- An older seeded hotel A keeps its row; only a missing profile is filled. B stays external/none (NULL).
UPDATE accommodations SET pms_profile_id='StayFlow' WHERE id='dev-hotel-a' AND pms_profile_id IS NULL;

-- Back-office staff for A. Same template-snapshot mechanism as the other staff.
INSERT INTO accommodation_staffs(id,accommodation_id,email,name,phone,is_active,created_at,updated_at) VALUES ('dev-accountant-a','dev-hotel-a','ha.bui@songhan.diid.vn','Bùi Thanh Hà','0903846172',true,(date_trunc('day',CURRENT_TIMESTAMP) - interval '28 days'),(date_trunc('day',CURRENT_TIMESTAMP) - interval '28 days')) ON CONFLICT DO NOTHING;
INSERT INTO auth_login_identities(id,email,password_hash,created_at,updated_at)
SELECT gen_random_uuid()::text, lower(btrim(email)), (SELECT hash FROM dev_password), (date_trunc('day',CURRENT_TIMESTAMP) - interval '28 days'), (date_trunc('day',CURRENT_TIMESTAMP) - interval '28 days') FROM accommodation_staffs WHERE id='dev-accountant-a' ON CONFLICT DO NOTHING;
INSERT INTO auth_staff_credentials(staff_id,accommodation_id,login_identity_id,created_at,updated_at)
SELECT s.id,s.accommodation_id,i.id,(date_trunc('day',CURRENT_TIMESTAMP) - interval '28 days'),(date_trunc('day',CURRENT_TIMESTAMP) - interval '28 days') FROM accommodation_staffs s JOIN auth_login_identities i ON i.email = lower(btrim(s.email)) WHERE s.id='dev-accountant-a' ON CONFLICT DO NOTHING;
INSERT INTO authorization_staff_access(staff_id,accommodation_id,revision,created_at,updated_at) VALUES ('dev-accountant-a','dev-hotel-a',1,(date_trunc('day',CURRENT_TIMESTAMP) - interval '28 days'),(date_trunc('day',CURRENT_TIMESTAMP) - interval '28 days')) ON CONFLICT DO NOTHING;
INSERT INTO authorization_staff_roles(staff_id,accommodation_id,role_code) SELECT 'dev-accountant-a','dev-hotel-a','accountant' WHERE NOT EXISTS (SELECT 1 FROM authorization_changes WHERE id='dev-accountant-a-initial-access') ON CONFLICT DO NOTHING;
INSERT INTO authorization_staff_permissions(staff_id,accommodation_id,permission_code) SELECT 'dev-accountant-a','dev-hotel-a',permission_code FROM authorization_role_template_permissions WHERE role_code='accountant' AND NOT EXISTS (SELECT 1 FROM authorization_changes WHERE id='dev-accountant-a-initial-access') ON CONFLICT DO NOTHING;
INSERT INTO authorization_changes(id,accommodation_id,target_staff_id,actor_type,actor_id,action,before_state,after_state,revision,occurred_at)
SELECT 'dev-accountant-a-initial-access','dev-hotel-a','dev-accountant-a','OWNER','dev-owner-a','INITIALIZE_ACCESS',
 '{"role_codes":[],"permission_codes":[],"delegatable_permission_codes":[]}'::jsonb,
 jsonb_build_object('role_codes',jsonb_build_array('accountant'),'permission_codes',coalesce((SELECT jsonb_agg(permission_code ORDER BY permission_code) FROM authorization_staff_permissions WHERE staff_id='dev-accountant-a'),'[]'::jsonb),'delegatable_permission_codes','[]'::jsonb),1,(date_trunc('day',CURRENT_TIMESTAMP) - interval '28 days')
WHERE NOT EXISTS (SELECT 1 FROM authorization_changes WHERE id='dev-accountant-a-initial-access') ON CONFLICT DO NOTHING;
INSERT INTO accommodation_staffs(id,accommodation_id,email,name,phone,is_active,created_at,updated_at) VALUES ('dev-storekeeper-a','dev-hotel-a','huy.nguyen@songhan.diid.vn','Nguyễn Quốc Huy','0868351724',true,(date_trunc('day',CURRENT_TIMESTAMP) - interval '28 days'),(date_trunc('day',CURRENT_TIMESTAMP) - interval '28 days')) ON CONFLICT DO NOTHING;
INSERT INTO auth_login_identities(id,email,password_hash,created_at,updated_at)
SELECT gen_random_uuid()::text, lower(btrim(email)), (SELECT hash FROM dev_password), (date_trunc('day',CURRENT_TIMESTAMP) - interval '28 days'), (date_trunc('day',CURRENT_TIMESTAMP) - interval '28 days') FROM accommodation_staffs WHERE id='dev-storekeeper-a' ON CONFLICT DO NOTHING;
INSERT INTO auth_staff_credentials(staff_id,accommodation_id,login_identity_id,created_at,updated_at)
SELECT s.id,s.accommodation_id,i.id,(date_trunc('day',CURRENT_TIMESTAMP) - interval '28 days'),(date_trunc('day',CURRENT_TIMESTAMP) - interval '28 days') FROM accommodation_staffs s JOIN auth_login_identities i ON i.email = lower(btrim(s.email)) WHERE s.id='dev-storekeeper-a' ON CONFLICT DO NOTHING;
INSERT INTO authorization_staff_access(staff_id,accommodation_id,revision,created_at,updated_at) VALUES ('dev-storekeeper-a','dev-hotel-a',1,(date_trunc('day',CURRENT_TIMESTAMP) - interval '28 days'),(date_trunc('day',CURRENT_TIMESTAMP) - interval '28 days')) ON CONFLICT DO NOTHING;
INSERT INTO authorization_staff_roles(staff_id,accommodation_id,role_code) SELECT 'dev-storekeeper-a','dev-hotel-a','storekeeper' WHERE NOT EXISTS (SELECT 1 FROM authorization_changes WHERE id='dev-storekeeper-a-initial-access') ON CONFLICT DO NOTHING;
INSERT INTO authorization_staff_permissions(staff_id,accommodation_id,permission_code) SELECT 'dev-storekeeper-a','dev-hotel-a',permission_code FROM authorization_role_template_permissions WHERE role_code='storekeeper' AND NOT EXISTS (SELECT 1 FROM authorization_changes WHERE id='dev-storekeeper-a-initial-access') ON CONFLICT DO NOTHING;
INSERT INTO authorization_changes(id,accommodation_id,target_staff_id,actor_type,actor_id,action,before_state,after_state,revision,occurred_at)
SELECT 'dev-storekeeper-a-initial-access','dev-hotel-a','dev-storekeeper-a','OWNER','dev-owner-a','INITIALIZE_ACCESS',
 '{"role_codes":[],"permission_codes":[],"delegatable_permission_codes":[]}'::jsonb,
 jsonb_build_object('role_codes',jsonb_build_array('storekeeper'),'permission_codes',coalesce((SELECT jsonb_agg(permission_code ORDER BY permission_code) FROM authorization_staff_permissions WHERE staff_id='dev-storekeeper-a'),'[]'::jsonb),'delegatable_permission_codes','[]'::jsonb),1,(date_trunc('day',CURRENT_TIMESTAMP) - interval '28 days')
WHERE NOT EXISTS (SELECT 1 FROM authorization_changes WHERE id='dev-storekeeper-a-initial-access') ON CONFLICT DO NOTHING;

-- A's second receptionist and two more housekeepers let replayed shifts rotate. Same template snapshots.
CREATE TEMP TABLE dev_extra_staff ON COMMIT DROP AS
SELECT * FROM (VALUES
 ('dev-receptionist-a-2','duyen.ho@songhan.diid.vn','Hồ Thị Mỹ Duyên','0398527461','receptionist'),
 ('dev-housekeeper-a-2','luc.ngo@songhan.diid.vn','Ngô Văn Lực','0856739214','housekeeper'),
 ('dev-housekeeper-a-3','hoa.huynh@songhan.diid.vn','Huỳnh Thị Hoa','0794168253','housekeeper')
) AS staff(id,email,name,phone,role_code);
INSERT INTO accommodation_staffs(id,accommodation_id,email,name,phone,is_active,created_at,updated_at)
SELECT id,'dev-hotel-a',email,name,phone,true,(date_trunc('day',CURRENT_TIMESTAMP) - interval '28 days'),(date_trunc('day',CURRENT_TIMESTAMP) - interval '28 days') FROM dev_extra_staff ON CONFLICT DO NOTHING;
INSERT INTO auth_login_identities(id,email,password_hash,created_at,updated_at)
SELECT gen_random_uuid()::text, lower(btrim(email)), (SELECT hash FROM dev_password), (date_trunc('day',CURRENT_TIMESTAMP) - interval '28 days'), (date_trunc('day',CURRENT_TIMESTAMP) - interval '28 days') FROM dev_extra_staff ON CONFLICT DO NOTHING;
INSERT INTO auth_staff_credentials(staff_id,accommodation_id,login_identity_id,created_at,updated_at)
SELECT e.id,'dev-hotel-a',i.id,(date_trunc('day',CURRENT_TIMESTAMP) - interval '28 days'),(date_trunc('day',CURRENT_TIMESTAMP) - interval '28 days') FROM dev_extra_staff e JOIN auth_login_identities i ON i.email = lower(btrim(e.email)) ON CONFLICT DO NOTHING;
INSERT INTO authorization_staff_access(staff_id,accommodation_id,revision,created_at,updated_at)
SELECT id,'dev-hotel-a',1,(date_trunc('day',CURRENT_TIMESTAMP) - interval '28 days'),(date_trunc('day',CURRENT_TIMESTAMP) - interval '28 days') FROM dev_extra_staff ON CONFLICT DO NOTHING;
INSERT INTO authorization_staff_roles(staff_id,accommodation_id,role_code)
SELECT s.id,'dev-hotel-a',s.role_code FROM dev_extra_staff s
WHERE NOT EXISTS (SELECT 1 FROM authorization_changes WHERE id=s.id || '-initial-access') ON CONFLICT DO NOTHING;
INSERT INTO authorization_staff_permissions(staff_id,accommodation_id,permission_code)
SELECT s.id,'dev-hotel-a',t.permission_code FROM dev_extra_staff s JOIN authorization_role_template_permissions t ON t.role_code=s.role_code
WHERE NOT EXISTS (SELECT 1 FROM authorization_changes WHERE id=s.id || '-initial-access') ON CONFLICT DO NOTHING;
INSERT INTO authorization_changes(id,accommodation_id,target_staff_id,actor_type,actor_id,action,before_state,after_state,revision,occurred_at)
SELECT s.id || '-initial-access','dev-hotel-a',s.id,'OWNER','dev-owner-a','INITIALIZE_ACCESS',
 '{"role_codes":[],"permission_codes":[],"delegatable_permission_codes":[]}'::jsonb,
 jsonb_build_object('role_codes',jsonb_build_array(s.role_code),'permission_codes',coalesce((SELECT jsonb_agg(permission_code ORDER BY permission_code) FROM authorization_staff_permissions WHERE staff_id=s.id),'[]'::jsonb),'delegatable_permission_codes','[]'::jsonb),1,(date_trunc('day',CURRENT_TIMESTAMP) - interval '28 days')
FROM dev_extra_staff s
WHERE NOT EXISTS (SELECT 1 FROM authorization_changes WHERE id=s.id || '-initial-access') ON CONFLICT DO NOTHING;

-- Policies stay at their defaults except VAT and the e-invoice seller, which the checkout e-invoice draft needs.
-- The seller is A's fictional operating company: a format-valid MST with the unassigned 99 prefix and a 1C<YY>T serial
-- (VAT invoice with a tax authority code, Decree 123/2020) for the current year, issued by hand (MANUAL_DRAFT).
INSERT INTO business_policies(id,accommodation_id,key,value,created_at,updated_at)
VALUES ('dev-policy-a-tax-vat','dev-hotel-a','tax.vat','{"enabled": true, "percent": 8}',(date_trunc('day',CURRENT_TIMESTAMP) - interval '28 days'),(date_trunc('day',CURRENT_TIMESTAMP) - interval '28 days')),
 ('dev-policy-a-einvoice-config','dev-hotel-a','einvoice.config',
  jsonb_build_object('issueMode','MANUAL_DRAFT','provider',NULL,'providerMode','SANDBOX',
                     'sellerName','Công ty TNHH Khách sạn Sông Hàn','sellerTaxCode','9900001041',
                     'sellerAddress','68 Bạch Đằng, P. Hải Châu, TP. Đà Nẵng','sellerPhone','02363555068',
                     'sellerEmail','ketoan@songhan.diid.vn','sellerBankAccount','0041000268135',
                     'sellerBankName','Vietcombank - Chi nhánh Đà Nẵng',
                     'serial','1C' || to_char(CURRENT_DATE,'YY') || 'TSH','template','1'),
  (date_trunc('day',CURRENT_TIMESTAMP) - interval '28 days'),(date_trunc('day',CURRENT_TIMESTAMP) - interval '28 days'))
ON CONFLICT DO NOTHING;

-- Pricing: one rate per room type, the Tết 2027 surcharge and two vouchers, none redeemed yet:
-- WELCOME10 (active percent) and OPENING2026 (expired fixed). Prices are before VAT and chosen so that the
-- 8% VAT price a guest sees is a familiar figure (625.000 -> 675.000, 12.500 -> 13.500).
INSERT INTO room_type_rates(id,accommodation_id,room_type_id,price_day,price_first_hour,price_extra_hour,price_overnight,created_at,updated_at) VALUES
 ('dev-rate-a-double','dev-hotel-a','dev-room-type-a',625000,125000,50000,375000,(date_trunc('day',CURRENT_TIMESTAMP) - interval '28 days'),(date_trunc('day',CURRENT_TIMESTAMP) - interval '28 days')),
 ('dev-rate-a-single','dev-hotel-a','dev-room-type-a-single',500000,100000,37500,300000,(date_trunc('day',CURRENT_TIMESTAMP) - interval '28 days'),(date_trunc('day',CURRENT_TIMESTAMP) - interval '28 days')),
 ('dev-rate-a-suite','dev-hotel-a','dev-room-type-a-suite',1250000,250000,75000,750000,(date_trunc('day',CURRENT_TIMESTAMP) - interval '28 days'),(date_trunc('day',CURRENT_TIMESTAMP) - interval '28 days'))
ON CONFLICT DO NOTHING;
INSERT INTO seasonal_price_rules(id,accommodation_id,name,room_type_id,from_date,to_date,delta_pct,is_active,created_at,updated_at)
VALUES ('dev-season-a-tet-2027','dev-hotel-a','Phụ thu Tết Nguyên Đán 2027',NULL,DATE '2027-02-04',DATE '2027-02-11',30,true,(date_trunc('day',CURRENT_TIMESTAMP) - interval '28 days'),(date_trunc('day',CURRENT_TIMESTAMP) - interval '28 days')) ON CONFLICT DO NOTHING;
INSERT INTO vouchers(id,accommodation_id,code,type,value,max_discount,min_spend,valid_from,valid_to,quota,used_count,is_active,version,created_at,updated_at) VALUES
 ('dev-voucher-a-welcome10','dev-hotel-a','WELCOME10','PERCENT',10,200000,500000,(date_trunc('day',CURRENT_TIMESTAMP) - interval '28 days'),CURRENT_TIMESTAMP + interval '180 days',100,0,true,0,(date_trunc('day',CURRENT_TIMESTAMP) - interval '28 days'),(date_trunc('day',CURRENT_TIMESTAMP) - interval '28 days')),
 ('dev-voucher-a-opening2026','dev-hotel-a','OPENING2026','FIXED',100000,0,1000000,(date_trunc('day',CURRENT_TIMESTAMP) - interval '28 days'),CURRENT_TIMESTAMP - interval '15 days',50,0,true,0,(date_trunc('day',CURRENT_TIMESTAMP) - interval '28 days'),(date_trunc('day',CURRENT_TIMESTAMP) - interval '28 days'))
ON CONFLICT DO NOTHING;

-- Inventory catalog: two fictional suppliers, ten goods and two services, two housekeeping consumables.
-- Goods are priced before VAT so the 8% VAT price a guest sees is round (25.000 -> 27.000, 50.000 -> 54.000).
-- Every stock starts at zero; receipts posted through the API bring goods in with their movements and payables.
INSERT INTO suppliers(id,accommodation_id,code,name,phone,email,tax_code,address,note,created_at,updated_at) VALUES
 ('dev-supplier-a-1','dev-hotel-a','NCC26-0001','Công ty TNHH Thương mại Đồ uống Hải Vân Xanh','02363900101','donhang@haivanxanh.diid.vn','9900001027','27 Lê Đình Dương, P. Hải Châu, TP. Đà Nẵng',NULL,(date_trunc('day',CURRENT_TIMESTAMP) - interval '28 days'),(date_trunc('day',CURRENT_TIMESTAMP) - interval '28 days')),
 ('dev-supplier-a-2','dev-hotel-a','NCC26-0002','Công ty TNHH Thực phẩm Ngũ Hành Lam','02363900102','kinhdoanh@nguhanhlam.diid.vn','9900001034','115 Lê Văn Hiến, P. Ngũ Hành Sơn, TP. Đà Nẵng','Giao hàng thứ Hai hằng tuần.',(date_trunc('day',CURRENT_TIMESTAMP) - interval '28 days'),(date_trunc('day',CURRENT_TIMESTAMP) - interval '28 days'))
ON CONFLICT DO NOTHING;
INSERT INTO catalog_items(id,accommodation_id,code,name,type,item_group,unit,price,has_vat,stock,low_threshold,is_active,created_at,updated_at)
SELECT item.id,'dev-hotel-a',item.code,item.name,item.type,item.item_group,item.unit,item.price,item.has_vat,0,item.low_threshold,true,(date_trunc('day',CURRENT_TIMESTAMP) - interval '28 days'),(date_trunc('day',CURRENT_TIMESTAMP) - interval '28 days')
FROM (VALUES
 ('dev-item-a-water','MH26-0001','Nước suối Aquafina 500ml','GOODS','FNB','Chai',12500,true,10),
 ('dev-item-a-noodle','MH26-0002','Mì ly Hảo Hảo','GOODS','FNB','Ly',25000,true,5),
 ('dev-item-a-beer','MH26-0003','Bia Sài Gòn lon 330ml','GOODS','MINIBAR','Lon',37500,true,6),
 ('dev-item-a-laundry','MH26-0004','Giặt ủi','SERVICE','LAUNDRY','Kg',50000,true,0),
 ('dev-item-a-airport','MH26-0005','Đưa đón sân bay','SERVICE','TRANSPORT','Chuyến',250000,true,0),
 ('dev-item-a-coke','MH26-0006','Coca-Cola lon 320ml','GOODS','FNB','Lon',25000,true,6),
 ('dev-item-a-tea','MH26-0007','Trà xanh Không Độ chai 455ml','GOODS','FNB','Chai',25000,true,6),
 ('dev-item-a-heineken','MH26-0008','Bia Heineken lon 330ml','GOODS','MINIBAR','Lon',50000,true,6),
 ('dev-item-a-peanuts','MH26-0009','Đậu phộng rang Tân Tân 100g','GOODS','FNB','Gói',25000,true,5),
 ('dev-item-a-cookies','MH26-0010','Bánh quy Cosy Marie 144g','GOODS','FNB','Gói',25000,true,5),
 ('dev-item-a-toothbrush','MH26-0011','Bộ bàn chải và kem đánh răng','GOODS','OTHER','Bộ',25000,true,5),
 ('dev-item-a-wine','MH26-0012','Rượu vang Đà Lạt chai 750ml','GOODS','MINIBAR','Chai',250000,true,2)
) AS item(id,code,name,type,item_group,unit,price,has_vat,low_threshold)
ON CONFLICT DO NOTHING;
INSERT INTO internal_items(id,accommodation_id,code,name,item_group,unit,stock,low_threshold,is_active,created_at,updated_at)
SELECT item.id,'dev-hotel-a',item.code,item.name,item.item_group,item.unit,0,item.low_threshold,true,(date_trunc('day',CURRENT_TIMESTAMP) - interval '28 days'),(date_trunc('day',CURRENT_TIMESTAMP) - interval '28 days')
FROM (VALUES
 ('dev-internal-a-towel','VT26-0001','Khăn tắm trắng 70x140','LINEN','Cái',10),
 ('dev-internal-a-shampoo','VT26-0002','Dầu gội mini 30ml','AMENITY','Chai',100)
) AS item(id,code,name,item_group,unit,low_threshold)
ON CONFLICT DO NOTHING;

-- Default channels: a hotel created through the API gets these three at creation (Communication
-- Channel.defaults, R7-android-25); the seed inserts A, B and C directly, so it adds the same rows. Nobody has joined
-- them yet; staff follow them from the app.
INSERT INTO communication_channels(id,accommodation_id,request_id,name,description,sort_order,is_active,is_voice_open,created_by_staff_id,created_at,updated_at)
SELECT 'dev-channel-' || scope || '-' || slug, 'dev-hotel-' || scope, NULL, name, description, sort_order, true, false, NULL,
       (date_trunc('day',CURRENT_TIMESTAMP) - interval '28 days'),(date_trunc('day',CURRENT_TIMESTAMP) - interval '28 days')
FROM (VALUES ('a'),('b'),('c')) AS hotels(scope)
CROSS JOIN (VALUES
 ('desk','Lễ tân','Trao đổi ca giữa lễ tân và quản lý',1),
 ('housekeeping','Buồng phòng','Phòng cần dọn, đồ dùng và sự cố trong phòng',2),
 ('hotel','Toàn khách sạn','Thông báo chung của khách sạn',3)
) AS channel(slug,name,description,sort_order)
ON CONFLICT DO NOTHING;

-- Seed bypasses Property.save; record only activation known at seeding, never invent previous transitions.
-- Older upgrade-test targets predate these tables; their later migration records the initial history.
DO $capacity_seed$
BEGIN
    IF to_regclass('room_capacity_history_coverage') IS NOT NULL THEN
        INSERT INTO room_capacity_history_coverage(room_id,accommodation_id,known_from)
        SELECT id,accommodation_id,CURRENT_TIMESTAMP FROM rooms WHERE accommodation_id IN ('dev-hotel-a','dev-hotel-b')
        ON CONFLICT DO NOTHING;
        INSERT INTO room_active_periods(id,accommodation_id,room_id,started_at)
        SELECT 'seed-active:'||r.id,r.accommodation_id,r.id,c.known_from
        FROM rooms r JOIN room_capacity_history_coverage c ON c.room_id=r.id
        WHERE r.accommodation_id IN ('dev-hotel-a','dev-hotel-b') AND r.is_active
          AND NOT EXISTS (SELECT 1 FROM room_active_periods p WHERE p.room_id=r.id)
        ON CONFLICT DO NOTHING;
    END IF;
END;
$capacity_seed$;

-- Owner ruling 2026-10-29 (T24): there is no test plan. The three named demo properties hold the real Business
-- combo (every cluster) with a far expiry, as a platform Admin would assign it; new customers still need an Admin.
-- Replays preserve existing Admin coverage choices, and move a database seeded with the retired DEVELOPMENT plan
-- onto Business before that plan is deleted.
DO $subscription_seed$
BEGIN
    IF to_regclass('subscription_plans') IS NOT NULL THEN
        UPDATE owner_subscriptions SET plan_code='BUSINESS',configured=false,months=12,
               expires_at=GREATEST(expires_at,TIMESTAMPTZ '2099-12-31 00:00:00+00')
        WHERE plan_code='DEVELOPMENT';
        DELETE FROM subscription_plan_entitlements WHERE plan_version_id IN
            (SELECT id FROM subscription_plan_versions WHERE plan_code='DEVELOPMENT');
        DELETE FROM subscription_plan_prices WHERE plan_version_id IN
            (SELECT id FROM subscription_plan_versions WHERE plan_code='DEVELOPMENT');
        DELETE FROM subscription_plan_versions WHERE plan_code='DEVELOPMENT';
        DELETE FROM subscription_plans WHERE code='DEVELOPMENT';
        WITH assigned AS (
            INSERT INTO owner_subscriptions(id,owner_id,plan_code,revision,updated_by,updated_at,months,starts_at,expires_at)
            SELECT 'dev-subscription:' || a.owner_id,a.owner_id,'BUSINESS','dev-v1','dev-admin',CURRENT_TIMESTAMP,12,
                   CURRENT_TIMESTAMP,TIMESTAMPTZ '2099-12-31 00:00:00+00'
            FROM accommodations a
            WHERE a.id IN ('dev-hotel-a','dev-hotel-b','dev-hotel-c')
              AND NOT EXISTS (SELECT 1 FROM subscription_properties p WHERE p.accommodation_id=a.id)
            GROUP BY a.owner_id
            ON CONFLICT DO NOTHING
            RETURNING id,owner_id
        )
        INSERT INTO subscription_properties(accommodation_id,subscription_id)
        SELECT a.id,s.id FROM accommodations a JOIN assigned s ON s.owner_id=a.owner_id
        WHERE a.id IN ('dev-hotel-a','dev-hotel-b','dev-hotel-c')
        ON CONFLICT DO NOTHING;
    END IF;
END;
$subscription_seed$;

-- GOI-review 2: an Owner's non-deleted hotels belong to one organization (NULL is a distinct assignment).
-- Refuse inconsistent history; never silently move existing customers. Deleted hotels retain their historic Agency.
DO $owner_agency$
BEGIN
    IF EXISTS (
        SELECT owner_id FROM accommodations WHERE deleted_at IS NULL GROUP BY owner_id
        HAVING count(DISTINCT agency_id) + CASE WHEN count(*) FILTER (WHERE agency_id IS NULL) > 0 THEN 1 ELSE 0 END > 1
    ) THEN
        RAISE EXCEPTION 'PROPERTY_OWNER_AGENCY_MISMATCH: non-deleted hotels of an Owner have different Agency organizations';
    END IF;
END;
$owner_agency$;

COMMIT;

-- PMS stay identities are observed from the provider; never invent them in the dev seed.
