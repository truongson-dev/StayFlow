-- Owner decisions: capacity blocks are BASE-only, sold per term in quantities. Existing rows remain one selected unit;
-- an absent row continues to mean zero. No subscription, request, term or historic snapshot is rewritten.
ALTER TABLE subscription_selected_options ADD COLUMN quantity integer NOT NULL DEFAULT 1 CHECK (quantity BETWEEN 1 AND 100000);
ALTER TABLE subscription_request_options ADD COLUMN quantity integer NOT NULL DEFAULT 1 CHECK (quantity BETWEEN 1 AND 100000);

INSERT INTO subscription_plans(code) VALUES ('CAPACITY_PROPERTY'), ('CAPACITY_ROOMS'), ('CAPACITY_STAFF');
INSERT INTO subscription_plan_versions(id,plan_code,name,kind,property_limit,room_limit,staff_limit,available,description)
VALUES ('capacity-property-v1','CAPACITY_PROPERTY','Thêm 1 cơ sở','CAPACITY',1,0,0,true,'Bổ sung 1 cơ sở cho gói Tùy chỉnh.'),
       ('capacity-rooms-v1','CAPACITY_ROOMS','Thêm 10 phòng','CAPACITY',0,10,0,true,'Bổ sung 10 phòng cho gói Tùy chỉnh.'),
       ('capacity-staff-v1','CAPACITY_STAFF','Thêm 5 nhân viên','CAPACITY',0,0,5,true,'Bổ sung 5 nhân viên cho gói Tùy chỉnh.');
-- Same derivation as V0_1_11: monthly x term x (1 - discount), rounded to the nearest 1,000 VND.
INSERT INTO subscription_plan_prices(plan_version_id,months,amount)
SELECT p.id,d.months,(round(p.monthly*d.months*(1-d.discount)/1000)*1000)::bigint
FROM (VALUES ('capacity-property-v1',149000::numeric),('capacity-rooms-v1',49000::numeric),
             ('capacity-staff-v1',29000::numeric)) p(id,monthly)
CROSS JOIN (VALUES (1,0::numeric),(3,0.05::numeric),(6,0.10::numeric),(12,0.17::numeric)) d(months,discount);
