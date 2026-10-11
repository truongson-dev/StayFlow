-- Human login ends only by revocation; access JWTs retain their short expiry.
-- Retire existing login credentials once so old expired sessions cannot become valid again.
UPDATE auth_refresh_sessions
SET revoked_at = GREATEST(CURRENT_TIMESTAMP, issued_at),
    updated_at = GREATEST(CURRENT_TIMESTAMP, issued_at)
WHERE revoked_at IS NULL;
ALTER TABLE auth_refresh_sessions DROP COLUMN expires_at;
ALTER TABLE auth_refresh_sessions DROP COLUMN work_shift_id;
-- OTP verification now completes login; duty starts separately through Staff.
DROP TABLE auth_pending_logins;

-- Permission ownership stays in Authorization. Staff owns the live duty fact.
-- Reads, personal account/support actions and returning one's held work remain
-- accessible outside a shift; operational writes require a live shift.
ALTER TABLE authorization_permissions
    ADD COLUMN requires_work_shift boolean NOT NULL DEFAULT false;
UPDATE authorization_permissions
SET requires_work_shift = true, updated_at = CURRENT_TIMESTAMP
WHERE staff_assignable AND domain_code IN
    ('booking', 'billing', 'finance', 'inventory', 'pricing', 'property', 'reservation', 'task', 'einvoice', 'configuration')
    AND code NOT LIKE '%.read' AND code NOT LIKE '%.monitor' AND code NOT LIKE '%.export';

-- New internal tasks and checkout cleaning have their own execution case. Legacy unlinked tasks remain valid.
ALTER TABLE requests DROP CONSTRAINT requests_check_3;
ALTER TABLE requests ADD CONSTRAINT requests_check_3 CHECK (
    case_id IS NULL OR
    (process_id = 'Process_StaffTask' AND case_id = id AND
        ((created_by_staff_id IS NOT NULL AND origin = 'manual') OR origin IN ('checkout_finalized', 'checkout_inspection', 'room_status_changed', 'scheduled_housekeeping', 'housekeeping_inspection', 'housekeeping_rework'))) OR
    (process_id <> 'Process_StaffTask' AND reservation_id IS NOT NULL AND created_by_staff_id IS NULL AND origin IN ('manual', 'checkout_inspection'))
);
CREATE UNIQUE INDEX requests_staff_process_case_uq ON requests (process_id, case_id) WHERE process_id = 'Process_StaffTask';

INSERT INTO bpmn_processes (id, version, bpmn_file, name, description, is_active, created_at, updated_at) VALUES
('Process_StaffTask', 1, $bpmn$<?xml version="1.0" encoding="UTF-8"?>
<bpmn:definitions xmlns:bpmn="http://www.omg.org/spec/BPMN/20100524/MODEL" xmlns:bpmndi="http://www.omg.org/spec/BPMN/20100524/DI" xmlns:dc="http://www.omg.org/spec/DD/20100524/DC" xmlns:di="http://www.omg.org/spec/DD/20100524/DI" id="Definitions_StaffTask" targetNamespace="https://stayflow.diid.vn/bpmn/staff-task">
  <bpmn:process id="Process_StaffTask" name="Công việc nội bộ và dọn phòng" isExecutable="false">
    <bpmn:startEvent id="StartEvent_TaskCreated" name="Tạo công việc"><bpmn:outgoing>Flow_CreatedToAwait</bpmn:outgoing></bpmn:startEvent>
    <bpmn:userTask id="Task_AwaitAssignee" name="Chờ nhận hoặc phân công"><bpmn:incoming>Flow_CreatedToAwait</bpmn:incoming><bpmn:outgoing>Flow_AwaitToPerform</bpmn:outgoing></bpmn:userTask>
    <bpmn:userTask id="Task_PerformWork" name="Thực hiện công việc"><bpmn:incoming>Flow_AwaitToPerform</bpmn:incoming><bpmn:outgoing>Flow_PerformToEnd</bpmn:outgoing></bpmn:userTask>
    <bpmn:endEvent id="EndEvent_WorkCompleted" name="Hoàn thành"><bpmn:incoming>Flow_PerformToEnd</bpmn:incoming></bpmn:endEvent>
    <bpmn:sequenceFlow id="Flow_CreatedToAwait" sourceRef="StartEvent_TaskCreated" targetRef="Task_AwaitAssignee" />
    <bpmn:sequenceFlow id="Flow_AwaitToPerform" sourceRef="Task_AwaitAssignee" targetRef="Task_PerformWork" />
    <bpmn:sequenceFlow id="Flow_PerformToEnd" sourceRef="Task_PerformWork" targetRef="EndEvent_WorkCompleted" />
  </bpmn:process>
  <bpmndi:BPMNDiagram id="Diagram_StaffTask"><bpmndi:BPMNPlane id="Plane_StaffTask" bpmnElement="Process_StaffTask">
    <bpmndi:BPMNShape id="Shape_Start" bpmnElement="StartEvent_TaskCreated"><dc:Bounds x="70" y="100" width="36" height="36" /></bpmndi:BPMNShape>
    <bpmndi:BPMNShape id="Shape_Await" bpmnElement="Task_AwaitAssignee"><dc:Bounds x="180" y="78" width="160" height="80" /></bpmndi:BPMNShape>
    <bpmndi:BPMNShape id="Shape_Perform" bpmnElement="Task_PerformWork"><dc:Bounds x="420" y="78" width="160" height="80" /></bpmndi:BPMNShape>
    <bpmndi:BPMNShape id="Shape_End" bpmnElement="EndEvent_WorkCompleted"><dc:Bounds x="660" y="100" width="36" height="36" /></bpmndi:BPMNShape>
    <bpmndi:BPMNEdge id="Edge_Start" bpmnElement="Flow_CreatedToAwait"><di:waypoint x="106" y="118" /><di:waypoint x="180" y="118" /></bpmndi:BPMNEdge>
    <bpmndi:BPMNEdge id="Edge_Await" bpmnElement="Flow_AwaitToPerform"><di:waypoint x="340" y="118" /><di:waypoint x="420" y="118" /></bpmndi:BPMNEdge>
    <bpmndi:BPMNEdge id="Edge_End" bpmnElement="Flow_PerformToEnd"><di:waypoint x="580" y="118" /><di:waypoint x="660" y="118" /></bpmndi:BPMNEdge>
  </bpmndi:BPMNPlane></bpmndi:BPMNDiagram>
</bpmn:definitions>$bpmn$::xml, 'Công việc nội bộ và dọn phòng',
'Tạo việc, chờ nhận hoặc phân công, thực hiện, trả việc và nhận lại, hoàn thành hoặc hủy.', true, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP);

-- Accounting business-day state and immutable closing history. Existing cash/folio ledgers remain authoritative.
CREATE TABLE finance_business_days (
    id text PRIMARY KEY,
    accommodation_id text NOT NULL REFERENCES accommodations(id),
    business_date date NOT NULL,
    opened_at timestamptz NOT NULL,
    closed_at timestamptz,
    closed_by_actor_type text,
    closed_by_actor_id text,
    note text,
    UNIQUE (accommodation_id, business_date),
    CHECK ((closed_at IS NULL AND closed_by_actor_type IS NULL AND closed_by_actor_id IS NULL)
        OR (closed_at IS NOT NULL AND closed_by_actor_type IS NOT NULL AND closed_by_actor_id IS NOT NULL)),
    CHECK (closed_at IS NULL OR closed_at >= opened_at),
    CHECK (closed_by_actor_type IS NULL OR closed_by_actor_type IN ('OWNER', 'STAFF')),
    CHECK (note IS NULL OR length(note) <= 500)
);
CREATE UNIQUE INDEX finance_business_days_one_open ON finance_business_days(accommodation_id) WHERE closed_at IS NULL;

-- Explicit closing permissions. Existing staff grants are not silently expanded.
INSERT INTO authorization_permissions(code, domain_code, name, staff_assignable, requires_work_shift, created_at, updated_at) VALUES
('finance.business_day.read','finance','View business-day closing checklist',true,false,CURRENT_TIMESTAMP,CURRENT_TIMESTAMP),
('finance.business_day.close','finance','Close accounting business day',true,true,CURRENT_TIMESTAMP,CURRENT_TIMESTAMP);
INSERT INTO authorization_role_template_permissions(role_code, permission_code) VALUES
('manager','finance.business_day.read'),('manager','finance.business_day.close'),
('accountant','finance.business_day.read'),('accountant','finance.business_day.close'),
('receptionist','finance.business_day.read');

-- Start accounting tracking for existing native hotels even when no financial posting occurs after deployment.
-- An older open cash shift anchors the cutover date until it is reconciled; historical ledger rows are untouched.
INSERT INTO finance_business_days(id, accommodation_id, business_date, opened_at)
SELECT gen_random_uuid()::text, a.id,
       LEAST(d.business_date, COALESCE(s.oldest_open_date, d.business_date)), CURRENT_TIMESTAMP
FROM accommodations a
LEFT JOIN business_policies p ON p.accommodation_id=a.id AND p.key='finance.cash_shift_mode'
CROSS JOIN LATERAL (SELECT CURRENT_TIMESTAMP AT TIME ZONE a.time_zone AS local_now) t
CROSS JOIN LATERAL (
    SELECT CASE WHEN t.local_now::time < COALESCE((p.value->>'businessDayClosesAt')::time, '06:00'::time)
                THEN t.local_now::date - 1 ELSE t.local_now::date END AS business_date
) d
LEFT JOIN LATERAL (
    SELECT MIN(business_date) AS oldest_open_date FROM cash_shifts
    WHERE accommodation_id=a.id AND status='OPEN'
) s ON true
WHERE a.pms_profile_id='StayFlow' AND a.deleted_at IS NULL
  AND NOT EXISTS (SELECT 1 FROM finance_business_days existing WHERE existing.accommodation_id=a.id);

-- Processing SLA observations retain the running BPMN activity and its original instance/version.
-- Receiver support must be deployed before this producer emits the new contract extension.
ALTER TABLE diflow_outbox DROP CONSTRAINT diflow_outbox_check_2;
ALTER TABLE diflow_outbox ADD CONSTRAINT diflow_outbox_check_2 CHECK (lifecycle IN (
    'SCHEDULE', 'ASSIGN', 'REASSIGN', 'START', 'SUSPEND', 'RESUME',
    'COMPLETE', 'WITHDRAW', 'ATE_ABORT', 'PI_ABORT', 'OBSERVE'));

-- Expand stay purposes.
-- Expand declaration purposes without guessing the intent of historical groups.
-- Codes are internal StayFlow contracts, not external government form identifiers.
ALTER TABLE guest_checkin_groups DROP CONSTRAINT guest_checkin_groups_purpose_check;
ALTER TABLE guest_checkin_groups ADD CONSTRAINT guest_checkin_groups_purpose_check
    CHECK (purpose IN ('leisure','business','study','visiting','conference','visiting_relatives','charity','international_organization','marriage','consulate','aid','embassy','settlement','marketing','journalism','commerce','visa_extension','other','medical_treatment','employment','tour_group','family_event'));

-- Snapshot service order vat.
-- One immutable nullable snapshot: NULL means VAT exempt, zero means zero-rated.
-- Posted orders recover the actual ledger rate. Unposted orders freeze the cutover policy;
-- this is a cutover value, not a claim that the old application recorded an acceptance-time rate.
ALTER TABLE service_orders ADD COLUMN vat_percent integer CHECK (vat_percent BETWEEN 0 AND 100);

-- Never silently invent the rate for a served booking order whose financial source is missing.
DO $$
BEGIN
    IF EXISTS (
        SELECT 1 FROM service_orders o
        WHERE o.booking_id IS NOT NULL AND o.served_at IS NOT NULL
          AND EXISTS (SELECT 1 FROM service_order_items i WHERE i.order_id=o.id AND i.accommodation_id=o.accommodation_id AND i.has_vat)
          AND NOT EXISTS (
              SELECT 1 FROM folio_charges c JOIN folios f ON f.id=c.folio_id AND f.accommodation_id=c.accommodation_id
              WHERE c.accommodation_id=o.accommodation_id AND f.booking_id=o.booking_id
                AND c.type='SERVICE' AND c.ref_type='SERVICE_ORDER' AND c.ref_id=o.id
          )
    ) THEN
        RAISE EXCEPTION 'Cannot snapshot VAT: served booking order is missing its SERVICE_ORDER folio charge';
    END IF;
END $$;

UPDATE service_orders o SET vat_percent = CASE
    WHEN o.booking_id IS NULL THEN NULL -- Legacy walk-in sales recorded their base total without added VAT.
    WHEN EXISTS (
        SELECT 1 FROM folio_charges c JOIN folios f ON f.id=c.folio_id AND f.accommodation_id=c.accommodation_id
        WHERE c.accommodation_id=o.accommodation_id AND f.booking_id=o.booking_id
          AND c.type='SERVICE' AND c.ref_type='SERVICE_ORDER' AND c.ref_id=o.id
    ) THEN (
        SELECT c.vat_percent FROM folio_charges c JOIN folios f ON f.id=c.folio_id AND f.accommodation_id=c.accommodation_id
        WHERE c.accommodation_id=o.accommodation_id AND f.booking_id=o.booking_id
          AND c.type='SERVICE' AND c.ref_type='SERVICE_ORDER' AND c.ref_id=o.id
    )
    ELSE (
        SELECT CASE WHEN COALESCE((p.value->>'enabled')::boolean,false)
                    THEN COALESCE((p.value->>'percent')::integer,8) ELSE NULL END
        FROM business_policies p WHERE p.accommodation_id=o.accommodation_id AND p.key='tax.vat'
    )
END;

-- Durable checkout invoice drafts.
-- Written atomically with checkout; completed jobs are removed, including their temporary buyer snapshot.
CREATE TABLE checkout_invoice_jobs (
    accommodation_id varchar(64) NOT NULL REFERENCES accommodations(id) ON DELETE RESTRICT,
    booking_id varchar(64) NOT NULL REFERENCES bookings(id) ON DELETE RESTRICT,
    buyer_name varchar(160),
    -- NULL disables a new automatic draft; existing drafts still follow the final folio. Zero is a valid rate.
    vat_percent integer CHECK (vat_percent BETWEEN 0 AND 100),
    attempts integer NOT NULL DEFAULT 0 CHECK (attempts >= 0),
    next_attempt_at timestamptz NOT NULL,
    created_at timestamptz NOT NULL,
    PRIMARY KEY (accommodation_id, booking_id)
);
CREATE INDEX checkout_invoice_jobs_due_idx ON checkout_invoice_jobs(next_attempt_at, booking_id);

-- Bind cleaning to room status generation.
-- Catalog edits keep the generation; operational status transitions advance it.
ALTER TABLE rooms ADD COLUMN status_generation bigint NOT NULL DEFAULT 0 CHECK (status_generation >= 0);
-- Unknown historic task generations deliberately remain NULL; they cannot automatically ready a newer dirty room.
ALTER TABLE requests ADD COLUMN room_status_generation bigint CHECK (room_status_generation >= 0);

-- Audit room operational status.
CREATE TABLE room_status_changes (
    id text PRIMARY KEY,
    accommodation_id text NOT NULL REFERENCES accommodations(id),
    room_id text NOT NULL REFERENCES rooms(id),
    from_status_id text NOT NULL REFERENCES room_statuses(id),
    to_status_id text NOT NULL REFERENCES room_statuses(id),
    actor_type text NOT NULL,
    actor_id text NOT NULL,
    reason varchar(500) NOT NULL CHECK (length(trim(reason)) > 0),
    occurred_at timestamptz NOT NULL
);

-- Record served order stock dispositions.
-- Physical outcomes are independent of a financial credit; consumed or wasted units must not reappear in stock.
CREATE TABLE service_order_stock_adjustments (
    accommodation_id text NOT NULL REFERENCES accommodations(id),
    order_id text NOT NULL REFERENCES service_orders(id),
    order_version bigint NOT NULL CHECK (order_version > 0),
    item_id text NOT NULL REFERENCES catalog_items(id),
    returned_qty integer NOT NULL CHECK (returned_qty >= 0),
    consumed_qty integer NOT NULL CHECK (consumed_qty >= 0),
    wasted_qty integer NOT NULL CHECK (wasted_qty >= 0),
    reason varchar(500) NOT NULL CHECK (length(trim(reason)) > 0),
    actor_type text NOT NULL,
    actor_id text NOT NULL,
    occurred_at timestamptz NOT NULL,
    PRIMARY KEY (accommodation_id, order_id, order_version, item_id),
    CHECK (returned_qty::bigint + consumed_qty::bigint + wasted_qty::bigint BETWEEN 1 AND 2147483647)
);

-- Capture task processing deadlines.
ALTER TABLE requests
    ADD COLUMN processing_started_at timestamptz,
    ADD COLUMN processing_reminder_at timestamptz,
    ADD COLUMN processing_deadline_at timestamptz,
    ADD COLUMN processing_reminded_at timestamptz,
    ADD COLUMN processing_escalated_at timestamptz,
    ADD CONSTRAINT requests_processing_clock CHECK (
        (processing_started_at IS NULL AND processing_reminder_at IS NULL AND processing_deadline_at IS NULL
            AND processing_reminded_at IS NULL AND processing_escalated_at IS NULL)
        OR (processing_started_at IS NOT NULL AND processing_reminder_at IS NOT NULL AND processing_deadline_at IS NOT NULL
            AND processing_reminder_at > processing_started_at
            AND processing_deadline_at > processing_reminder_at
            AND (processing_reminded_at IS NULL OR processing_reminded_at >= processing_reminder_at)
            AND (processing_escalated_at IS NULL OR processing_escalated_at >= processing_deadline_at))
    );
CREATE INDEX requests_processing_due ON requests(processing_deadline_at,id)
    WHERE processing_started_at IS NOT NULL AND processing_escalated_at IS NULL
    AND status IN ('broadcasted','claimed','force_assigned','escalated_to_reception');

-- Existing in-flight work gets the rollout policy. Use its recorded first acceptance when available;
-- a held legacy task without an acceptance fact starts from rollout observation, not an invented historical time.
WITH observed AS (
    SELECT r.id, COALESCE(MIN(a.occurred_at), CURRENT_TIMESTAMP) AS started_at
    FROM requests r
    LEFT JOIN request_activities a ON a.accommodation_id=r.accommodation_id AND a.request_id=r.id
        AND a.action IN ('claim','assign') AND a.occurred_at >= r.created_at
    WHERE r.status IN ('broadcasted','claimed','force_assigned','escalated_to_reception')
    GROUP BY r.id, r.owner_staff_id
    HAVING MIN(a.occurred_at) IS NOT NULL OR r.owner_staff_id IS NOT NULL
)
UPDATE requests r SET processing_started_at=o.started_at,
    processing_reminder_at=o.started_at+INTERVAL '30 minutes',
    processing_deadline_at=o.started_at+INTERVAL '60 minutes'
FROM observed o WHERE r.id=o.id;

-- Audit rejected process event retries.
CREATE TABLE diflow_event_retries (
    event_id text NOT NULL REFERENCES diflow_outbox(event_id),
    accommodation_id text NOT NULL REFERENCES accommodations(id),
    failed_at timestamptz NOT NULL,
    failure_reason varchar(500),
    actor_type text NOT NULL,
    actor_id text NOT NULL,
    reason varchar(500) NOT NULL CHECK (length(trim(reason)) > 0),
    retried_at timestamptz NOT NULL,
    PRIMARY KEY(event_id, failed_at)
);
CREATE INDEX diflow_outbox_rejected_scope_idx ON diflow_outbox(accommodation_id,event_id) WHERE failed_at IS NOT NULL;

INSERT INTO authorization_permissions(code,domain_code,name,staff_assignable,created_at,updated_at)
VALUES ('analytic.process.replay','analytic','Retry rejected process event delivery',true,CURRENT_TIMESTAMP,CURRENT_TIMESTAMP)
ON CONFLICT (code) DO NOTHING;
-- Owners hold their catalog. Staff must receive an explicit grant; monitoring alone cannot replay events.

-- Allow scheduled housekeeping tasks.
-- Scheduled visits reuse requests and its primary key, lifecycle, evidence, SLA and history.

-- Pause stayover cleaning for dnd.
-- Keep the existing request identity, owner, evidence and history while DND pauses its SLA.
ALTER TABLE requests ADD COLUMN waiting_pause_millis bigint NOT NULL DEFAULT 0 CHECK (waiting_pause_millis >= 0);
ALTER TABLE requests ADD COLUMN deferred_at timestamptz;
ALTER TABLE requests ADD COLUMN deferred_until timestamptz;
ALTER TABLE requests ADD CONSTRAINT requests_deferral_check CHECK (
    (deferred_at IS NULL AND deferred_until IS NULL) OR
    (deferred_at IS NOT NULL AND deferred_until IS NOT NULL AND deferred_until > deferred_at AND
     (origin = 'scheduled_housekeeping' OR
      (origin IN ('housekeeping_inspection', 'housekeeping_rework') AND reservation_id IS NOT NULL AND room_status_generation IS NULL)) AND
     status IN ('broadcasted','claimed','force_assigned','escalated_to_reception'))
);

-- Stay do not disturb.
-- A room-visit preference, not another task or workflow table. Cleared on departure/move/reversal.
ALTER TABLE reservations ADD COLUMN do_not_disturb_until TIMESTAMPTZ;
ALTER TABLE reservations ADD CONSTRAINT reservations_dnd_occupied_ck
    CHECK (do_not_disturb_until IS NULL OR (occupancy_applied_at IS NOT NULL AND checkout_finalized_at IS NULL));

-- Link post clean inspections.
-- Reuse requests for supervisor inspection; the unique parent link captures one inspection per cleaning.
ALTER TABLE requests ADD COLUMN inspection_for_task_id TEXT;
ALTER TABLE requests ADD CONSTRAINT requests_inspection_parent_fk FOREIGN KEY (inspection_for_task_id) REFERENCES requests(id);
CREATE UNIQUE INDEX requests_inspection_parent_uq ON requests (inspection_for_task_id) WHERE inspection_for_task_id IS NOT NULL;
ALTER TABLE requests ADD CONSTRAINT requests_inspection_link_ck CHECK (
    (origin = 'housekeeping_inspection') = (inspection_for_task_id IS NOT NULL)
    AND (inspection_for_task_id IS NULL OR
        (inspection_for_task_id <> id AND room_id IS NOT NULL AND created_by_staff_id IS NOT NULL AND category = 'house-keeping'))
);

-- A supervisor visit to an occupied room obeys the same guest privacy as its cleaning.
