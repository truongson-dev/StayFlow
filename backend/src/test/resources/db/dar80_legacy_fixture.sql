-- Synthetic migration fixture, applied only to the disposable historical PMS schema.
INSERT INTO room_types(id,accommodation_id,code,name,standard_adult,standard_children,max_adult,max_children,created_at,updated_at) VALUES ('legacy-type','legacy-hotel','LEGACY','Legacy',2,0,2,1,now(),now());
INSERT INTO floors(id,accommodation_id,code,name,created_at,updated_at) VALUES ('legacy-floor','legacy-hotel','LEGACY','Legacy',now(),now());
INSERT INTO room_statuses(id,accommodation_id,name,code,created_at,updated_at) VALUES ('legacy-status','legacy-hotel','Ready','READY',now(),now());
INSERT INTO rooms(id,accommodation_id,room_type_id,floor_id,room_status_id,code,created_at,updated_at)
    VALUES ('legacy-room','legacy-hotel','legacy-type','legacy-floor','legacy-status','101',now(),now());
INSERT INTO guests(id,accommodation_id,code,full_name,source,created_at,updated_at)
    VALUES ('legacy-guest','legacy-hotel','G26-0001','Migration fixture','DIRECT',now(),now());
INSERT INTO reservations(id,accommodation_id,room_id,code,starts_at,expires_at,occupancy_applied_at)
    VALUES ('legacy-stay','legacy-hotel','legacy-room','LEGACY01',now()-interval '1 day',now()+interval '1 day',now()-interval '1 day'),
           ('pms-only-stay','legacy-hotel','legacy-room','LEGACY02',now()-interval '10 day',now()-interval '9 day',now()-interval '10 day');
UPDATE reservations SET checkout_finalized_at=expires_at WHERE id='pms-only-stay';
INSERT INTO bookings(id,accommodation_id,code,booker_guest_id,source,status,check_in_at,check_out_at,created_by_actor_type,created_by_actor_id,created_at,updated_at)
    VALUES ('legacy-booking','legacy-hotel','BK26-0001','legacy-guest','DIRECT','CHECKED_IN',now()-interval '1 day',now()+interval '1 day','OWNER','legacy-owner',now(),now());
INSERT INTO booking_rooms(id,accommodation_id,booking_id,room_type_id,room_id,rate_plan,base_amount,room_total,status,reservation_id,checked_in_at,created_at,updated_at)
    VALUES ('old-room-line','legacy-hotel','legacy-booking','legacy-type','legacy-room','DAY',100,90,'IN_HOUSE','legacy-stay',now()-interval '1 day',now(),now()),
           ('pending-line','legacy-hotel','legacy-booking','legacy-type',NULL,'DAY',200,200,'PENDING',NULL,NULL,now(),now());
INSERT INTO guest_checkin_groups(id,accommodation_id,code,check_in_date,check_out_date,purpose,room_preference,ota_source,status,expires_at,created_at,updated_at)
    VALUES ('legacy-group','legacy-hotel','ABC123',current_date,current_date+1,'leisure','standard','not_online','OPEN',now()+interval '1 day',now(),now());
INSERT INTO guest_identities(id,accommodation_id,guest_id,checkin_group_id,booking_id,role,age_group,key_id,nonce,ciphertext,created_at,updated_at)
    VALUES ('old-identity','legacy-hotel','legacy-guest','legacy-group','legacy-booking','REPRESENTATIVE','ADULT','retired-key','unchanged-nonce','unchanged-ciphertext',now(),now());
INSERT INTO guest_identities(id,accommodation_id,guest_id,booking_id,role,age_group,identity_hash,purged_at,created_at,updated_at)
    VALUES ('purged-identity','legacy-hotel','legacy-guest','legacy-booking','MEMBER','ADULT',repeat('a',64),now(),now(),now());
INSERT INTO booking_occupants(id,accommodation_id,booking_id,booking_room_id,identity_id,guest_id,age_group,is_primary,created_at,updated_at)
    VALUES ('old-occupant','legacy-hotel','legacy-booking','old-room-line','old-identity','legacy-guest','ADULT',true,now(),now());
INSERT INTO folios(id,accommodation_id,booking_id,status,created_at,updated_at)
    VALUES ('legacy-folio','legacy-hotel','legacy-booking','OPEN',now(),now());
INSERT INTO folio_charges(id,accommodation_id,folio_id,type,description,quantity,unit_amount,amount,ref_type,ref_id,created_at,updated_at)
    VALUES ('legacy-charge','legacy-hotel','legacy-folio','ROOM','Room',1,90,90,'BOOKING_ROOM','old-room-line',now(),now());
INSERT INTO booking_history(id,accommodation_id,booking_id,action,detail,created_at)
    VALUES ('legacy-history','legacy-hotel','legacy-booking','created','{"bookingRoomId":"old-room-line","rooms":[{"bookingRoomId":"old-room-line"},{"bookingRoomId":"pending-line"}],"unchanged":"old-room-line"}',now());
