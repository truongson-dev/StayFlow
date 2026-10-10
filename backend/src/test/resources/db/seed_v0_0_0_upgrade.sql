-- Synthetic records created after the production V0_0_0 migration in isolated tests only.
INSERT INTO accommodation_owner(id,email,password_hash,name,created_at,updated_at)
VALUES ('upgrade-owner','upgrade@example.test','test-hash','Owner',now(),now());
INSERT INTO accommodations(id,owner_id,name,code,type,status,created_at,updated_at)
VALUES ('upgrade-hotel','upgrade-owner','Hotel','UPGRADE','hotel','active',now(),now()),
       ('empty-hotel','upgrade-owner','Empty hotel','EMPTY','hotel','suspended',now(),now());
INSERT INTO floors(id,accommodation_id,code,name,created_at,updated_at)
VALUES ('upgrade-floor','upgrade-hotel','F','Floor',now(),now());
INSERT INTO room_types(id,accommodation_id,code,name,standard_adult,standard_children,max_adult,max_children,created_at,updated_at)
VALUES ('upgrade-type','upgrade-hotel','DOUBLE','Double',2,0,3,1,now(),now());
INSERT INTO room_statuses(id,accommodation_id,code,name,is_active,created_at,updated_at)
VALUES ('upgrade-status','upgrade-hotel','DIRTY','Custom label',false,now(),now());
INSERT INTO rooms(id,accommodation_id,code,room_type_id,floor_id,room_status_id,created_at,updated_at)
VALUES ('upgrade-room','upgrade-hotel','101','upgrade-type','upgrade-floor','upgrade-status',now(),now());
INSERT INTO reservations(id,accommodation_id,room_id,code,starts_at,expires_at,occupancy_applied_at,checkout_finalized_at)
VALUES ('active','upgrade-hotel','upgrade-room','ACTIVE01',now()-interval '1 hour',now()+interval '1 day',now(),null),
       ('expired','upgrade-hotel','upgrade-room','EXPIRED1',now()-interval '2 days',now()-interval '1 day',now()-interval '2 days',null),
       ('closed','upgrade-hotel','upgrade-room','CLOSED01',now()-interval '4 days',now()-interval '3 days',now()-interval '4 days',now()-interval '3 days'),
       ('future','upgrade-hotel','upgrade-room','FUTURE01',now()+interval '2 days',now()+interval '3 days',null,null),
       ('no-arrival','upgrade-hotel','upgrade-room','UNKNOWN1',null,now()+interval '1 day',null,null);
INSERT INTO requests(id,accommodation_id,room_id,reservation_id,category,content,status,origin,created_at,updated_at)
VALUES ('upgrade-task','upgrade-hotel','upgrade-room','active','house-keeping','Existing request','broadcasted','manual',now(),now());
INSERT INTO request_attachments(id,accommodation_id,request_id,uploaded_by_reservation_id,purpose,original_filename,media_type,size_bytes,storage_key,uploaded_at)
VALUES ('upgrade-attachment','upgrade-hotel','upgrade-task','active','request','fixture.jpg','image/jpeg',123,'test/fixture.jpg',now());
INSERT INTO request_activities(id,accommodation_id,request_id,actor_reservation_id,action,details,occurred_at)
VALUES ('upgrade-activity','upgrade-hotel','upgrade-task','active','created','{}',now());
INSERT INTO communication_channels(id,accommodation_id,request_id,name,created_at,updated_at)
VALUES ('upgrade-channel','upgrade-hotel','upgrade-task','Task chat',now(),now());
INSERT INTO communication_messages(id,accommodation_id,channel_id,sender_reservation_id,body,client_message_id,created_at,updated_at)
VALUES ('upgrade-message','upgrade-hotel','upgrade-channel','active','Existing message','upgrade-client-message',now(),now());
INSERT INTO reservation_pms_stays(id,accommodation_id,pms_source,pms_account_id,pms_booking_id,pms_room_stay_id,room_id,reservation_id,cleaning_task_id,created_at,updated_at)
VALUES ('upgrade-pms','upgrade-hotel','KiotViet','external-account','external-booking','external-line','upgrade-room','active','upgrade-task',now(),now());
INSERT INTO reservation_guest_links(id,reservation_id,token_hash,created_at)
VALUES ('00000000-0000-4000-8000-000000000080','active',repeat('a',64),now());
