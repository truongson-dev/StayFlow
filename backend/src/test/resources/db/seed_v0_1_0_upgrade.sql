-- Synthetic v0.1.0 billing records, loaded on top of seed_v0_0_0_upgrade.sql in isolated upgrade tests only.
INSERT INTO guests(id,accommodation_id,code,source,created_at,updated_at)
VALUES ('upgrade-guest','upgrade-hotel','G26-0001','DIRECT',now(),now());
INSERT INTO bookings(id,accommodation_id,code,booker_guest_id,source,status,check_in_at,check_out_at,created_by_actor_type,created_by_actor_id,created_at,updated_at)
VALUES ('upgrade-booking','upgrade-hotel','BK26-0001','upgrade-guest','DIRECT','CONFIRMED',now()+interval '1 day',now()+interval '2 days',
        'OWNER','upgrade-owner',now(),now());
INSERT INTO reservations(id,accommodation_id,booking_id,room_type_id,rate_plan,base_amount,room_total,status,starts_at,expires_at,created_at,updated_at)
VALUES ('upgrade-booking-room','upgrade-hotel','upgrade-booking','upgrade-type','DAY',500000,500000,'PENDING',
        now()+interval '1 day',now()+interval '2 days',now(),now());
INSERT INTO folios(id,accommodation_id,booking_id,status,created_at,updated_at)
VALUES ('upgrade-folio','upgrade-hotel','upgrade-booking','OPEN',now(),now());
INSERT INTO folio_charges(id,accommodation_id,folio_id,type,description,quantity,unit_amount,amount,ref_type,ref_id,created_at,updated_at)
VALUES ('upgrade-charge-room','upgrade-hotel','upgrade-folio','ROOM','Double (DAY)',1,500000,500000,'BOOKING_ROOM','upgrade-booking-room',now(),now()),
       ('upgrade-charge-service','upgrade-hotel','upgrade-folio','SERVICE','SO26-0001 Water x1',1,10000,10000,'SERVICE_ORDER','upgrade-order',now(),now());
INSERT INTO catalog_items(id,accommodation_id,code,name,type,item_group,unit,price,has_vat,stock,created_at,updated_at)
VALUES ('upgrade-item','upgrade-hotel','MH26-0001','Water','GOODS','FNB','Chai',10000,false,5,now(),now());
INSERT INTO inventory_documents(id,accommodation_id,code,type,status,document_date,total,posted_at,created_by_actor_type,created_by_actor_id,
                                posted_by_actor_type,posted_by_actor_id,created_at,updated_at)
VALUES ('upgrade-document','upgrade-hotel','PN26-0001','IN','POSTED',current_date,20000,now(),'OWNER','upgrade-owner','OWNER','upgrade-owner',
        now(),now());
INSERT INTO inventory_document_lines(id,accommodation_id,document_id,item_id,qty,unit_cost,line_total,created_at)
VALUES ('upgrade-document-line','upgrade-hotel','upgrade-document','upgrade-item',5,4000,20000,now());
INSERT INTO inventory_movements(id,accommodation_id,item_id,source,source_id,qty_delta,stock_before,stock_after,unit_cost,created_at)
VALUES ('upgrade-movement','upgrade-hotel','upgrade-item','DOCUMENT','upgrade-document',5,0,5,4000,now());
INSERT INTO service_orders(id,accommodation_id,code,type,booking_id,status,total,created_by_actor_type,created_by_actor_id,created_at,updated_at)
VALUES ('upgrade-order','upgrade-hotel','SO26-0001','FNB','upgrade-booking','NEW',10000,'OWNER','upgrade-owner',now(),now());
INSERT INTO service_order_items(id,accommodation_id,order_id,item_id,item_name,qty,unit_price,line_total,created_at)
VALUES ('upgrade-order-item','upgrade-hotel','upgrade-order','upgrade-item','Water',1,10000,10000,now());
INSERT INTO einvoices(id,accommodation_id,code,booking_id,issue_mode,status,buyer_name,serial,base_amount,vat_percent,vat_amount,total,created_at,updated_at)
VALUES ('upgrade-einvoice','upgrade-hotel','EIV26-0001','upgrade-booking','MANUAL_DRAFT','DRAFT','Guest','1C26TYY',500000,8,40000,540000,now(),now());
INSERT INTO einvoice_lines(id,accommodation_id,einvoice_id,line_no,description,unit,quantity,unit_price,amount,vat_percent,vat_amount,total,ref_type,ref_id)
VALUES ('upgrade-einvoice-line','upgrade-hotel','upgrade-einvoice',1,'Double (DAY)','Lần',1,500000,500000,8,40000,540000,'ROOM','upgrade-charge-room');
