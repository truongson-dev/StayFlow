-- 0.1.32 Why a DiAgent step did not happen as decided, kept with its run: an approved action dropped because the page
-- changed after Guard, or one the browser could not run. The extension sends the list with the run's finish (at most 50
-- entries of kind, fixed reason code, page hash and action key; never page text). Additive only: the column is new,
-- nullable and empty for every earlier run, and the previous backend never writes it.
ALTER TABLE pmsautomation_navigation_runs
    ADD COLUMN interruptions jsonb NULL;
-- The check holds at once (every row is NULL) and the previous backend never writes the column.
ALTER TABLE pmsautomation_navigation_runs
    ADD CONSTRAINT pmsautomation_navigation_runs_interruptions_ck
        CHECK (interruptions IS NULL OR (jsonb_typeof(interruptions) = 'array' AND jsonb_array_length(interruptions) BETWEEN 1 AND 50)) NOT VALID;
ALTER TABLE pmsautomation_navigation_runs VALIDATE CONSTRAINT pmsautomation_navigation_runs_interruptions_ck;
COMMENT ON COLUMN pmsautomation_navigation_runs.interruptions IS 'Steps that did not happen as decided: [{kind, reason, source, action}], at most 50; NULL when none.';

-- Owner decision 2026-11-05: Starter 349,000/month, Pro 649,000/month; other catalog prices remain doubled.
-- Starter/Pro retain the 0/5/10/17% term discounts and nearest-1,000 rounding. Other entries preserve doubled term rounding.
-- Follow the catalog editor's versioning: keep historical prices, entitlements and composition on the old version;
-- copy limits/availability/grants unchanged and include services/stock, finance/invoicing and PMS in Starter/Pro
-- for new and existing subscribers.
-- Existing agreements, requests, coverage and trial periods
-- are untouched. A stale draft quote sees a different version and must be reviewed through the existing use case.
DO $subscription_price_revision$
DECLARE
    previous subscription_plan_versions%ROWTYPE;
    next_id text;
BEGIN
    PERFORM pg_advisory_xact_lock(hashtextextended('stayflow-subscription-assignment', 0));
    FOR previous IN
        SELECT * FROM subscription_plan_versions
        WHERE is_current AND plan_code <> 'TRIAL'
        ORDER BY plan_code FOR UPDATE
    LOOP
        next_id := gen_random_uuid()::text;
        UPDATE subscription_plan_versions SET is_current = false WHERE id = previous.id;
        INSERT INTO subscription_plan_versions
            (id, plan_code, name, property_limit, room_limit, staff_limit, description, revision, available, kind)
        VALUES
            (next_id, previous.plan_code, previous.name, previous.property_limit, previous.room_limit,
             previous.staff_limit,
             CASE previous.plan_code
                 WHEN 'STARTER' THEN 'Nền tảng quản lý cơ sở lưu trú, tập trung hoạt động kinh doanh và vận hành trong một hệ thống.'
                 WHEN 'PRO' THEN 'Điều phối lễ tân, buồng phòng và các bộ phận để công việc có người phụ trách, tiến độ rõ ràng.'
                 WHEN 'BUSINESS' THEN 'Nắm tình hình kinh doanh, tra cứu bằng AI và nhìn rõ điểm nghẽn để điều hành có cơ sở.'
                 WHEN 'ENTERPRISE' THEN 'Dành cho chuỗi lưu trú cần quy mô phòng, nhân sự và cơ sở được thống nhất theo hợp đồng.'
                 ELSE previous.description
             END,
             previous.revision + 1, previous.available, previous.kind);
        INSERT INTO subscription_plan_prices (plan_version_id, months, amount)
            SELECT next_id, months,
                CASE WHEN previous.plan_code IN ('STARTER', 'PRO') THEN
                    (round((CASE previous.plan_code WHEN 'STARTER' THEN 349000 ELSE 649000 END)::numeric
                        * months * (CASE months WHEN 3 THEN 0.95 WHEN 6 THEN 0.90 WHEN 12 THEN 0.83 ELSE 1 END)
                        / 1000) * 1000)::bigint
                ELSE amount * 2 END
            FROM subscription_plan_prices WHERE plan_version_id = previous.id;
        INSERT INTO subscription_plan_entitlements (plan_version_id, permission_code)
            SELECT next_id, permission_code FROM subscription_plan_entitlements WHERE plan_version_id = previous.id;
        INSERT INTO subscription_plan_components (plan_version_id, component_code)
            SELECT next_id, component_code FROM subscription_plan_components WHERE plan_version_id = previous.id;
        IF previous.plan_code IN ('STARTER', 'PRO') THEN
            INSERT INTO subscription_plan_components (plan_version_id, component_code)
                VALUES (next_id, 'PMS_SYNC'), (next_id, 'SERVICES_STOCK'), (next_id, 'FINANCE_INVOICING')
                ON CONFLICT DO NOTHING;
        END IF;
    END LOOP;
END
$subscription_price_revision$;

-- 0.1.32 (process case client steps) A step a screen reports for a BPMN case is applied once. Each screen numbers its own steps from 1 (the guest
-- who asks to leave and the desk that answers report against one checkout case), so StayFlow keeps the numbers it applied per
-- person: sending a step again after a lost answer records nothing twice, and one person's step never reads as a replay of
-- the other's. Additive only: the table is new and the previous backend never reads or writes it.
CREATE TABLE process_case_client_steps (
    process_id text NOT NULL,
    case_id text NOT NULL,
    actor_id text NOT NULL,
    client_seq bigint NOT NULL,
    applied_at timestamptz NOT NULL,
    CONSTRAINT process_case_client_steps_pkey PRIMARY KEY (process_id, case_id, actor_id, client_seq),
    CONSTRAINT process_case_client_steps_seq_ck CHECK (client_seq >= 0)
);
COMMENT ON TABLE process_case_client_steps IS 'Client step numbers already applied to a process case, per person; the case lock serializes writers.';

-- 0.1.32 (check-in process version 2) Check-in process version 2: the model a receptionist's screens report steps against. It is version 1 with every
-- element id kept except the two things the real screens do differently: the guest's PWA declaration, done at home before
-- the arrival, is a chain of milestones (intermediate events, no desk time) instead of tasks and a loop, and the desk's
-- manual entry is the room steps' own "Nhập thông tin khách và gán vào phòng" instead of a task before them. It adds
-- "Quay lại" (interrupting boundary events that send the token back to an earlier step) and "Còn người chưa có phòng?"
-- after the access QR, so a group walks the room steps once per arrival. Version 1 stays for the cases it already holds;
-- a model is never edited, a change is a new version. Version 2 becomes the active one (one active version per process).
UPDATE bpmn_processes
SET is_active = false, updated_at = CURRENT_TIMESTAMP
WHERE id = 'Process_CheckIn' AND version = 1 AND is_active;

INSERT INTO bpmn_processes (id, version, bpmn_file, name, description, is_active, created_at, updated_at) VALUES
('Process_CheckIn', 2, $bpmn$<?xml version="1.0" encoding="UTF-8"?>
<bpmn:definitions xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance" xmlns:bpmn="http://www.omg.org/spec/BPMN/20100524/MODEL" xmlns:bpmndi="http://www.omg.org/spec/BPMN/20100524/DI" xmlns:dc="http://www.omg.org/spec/DD/20100524/DC" xmlns:di="http://www.omg.org/spec/DD/20100524/DI" id="Definitions_CheckIn" targetNamespace="https://stayflow.diid.vn/bpmn/check-in">
  <bpmn:collaboration id="Collaboration_CheckIn">
    <bpmn:participant id="Participant_CheckIn" name="Quy trình check-in" processRef="Process_CheckIn" />
  </bpmn:collaboration>
  <bpmn:process id="Process_CheckIn" name="Quy trình check-in" isExecutable="false">
    <bpmn:laneSet id="LaneSet_CheckIn">
      <bpmn:lane id="Lane_Guest" name="Khách lưu trú">
        <bpmn:flowNodeRef>StartEvent_GuestArrives</bpmn:flowNodeRef>
        <bpmn:flowNodeRef>Event_GuestAccessedPWA</bpmn:flowNodeRef>
        <bpmn:flowNodeRef>Event_GuestDeclared</bpmn:flowNodeRef>
        <bpmn:flowNodeRef>Event_GuestsAdded</bpmn:flowNodeRef>
        <bpmn:flowNodeRef>Event_GuestCreatedQR</bpmn:flowNodeRef>
        <bpmn:flowNodeRef>Event_GuestPresentedQR</bpmn:flowNodeRef>
        <bpmn:flowNodeRef>EndEvent_GuestGrantedAccess</bpmn:flowNodeRef>
      </bpmn:lane>
      <bpmn:lane id="Lane_Receptionist" name="Lễ tân">
        <bpmn:flowNodeRef>Gateway_ClassifyMerge</bpmn:flowNodeRef>
        <bpmn:flowNodeRef>Task_ClassifyGuestFlow</bpmn:flowNodeRef>
        <bpmn:flowNodeRef>Gateway_GuestSelfDeclare</bpmn:flowNodeRef>
        <bpmn:flowNodeRef>Gateway_ScanMerge</bpmn:flowNodeRef>
        <bpmn:flowNodeRef>Task_ScanOrEnterCheckInQR</bpmn:flowNodeRef>
        <bpmn:flowNodeRef>Gateway_CheckInQRJoin</bpmn:flowNodeRef>
        <bpmn:flowNodeRef>Task_MatchGuestInfo</bpmn:flowNodeRef>
        <bpmn:flowNodeRef>Gateway_InfoValid</bpmn:flowNodeRef>
        <bpmn:flowNodeRef>Task_EditGuestInfo</bpmn:flowNodeRef>
        <bpmn:flowNodeRef>Gateway_InfoJoin</bpmn:flowNodeRef>
        <bpmn:flowNodeRef>Gateway_CheckRoomMerge</bpmn:flowNodeRef>
        <bpmn:flowNodeRef>Task_CheckRoomAndSelect</bpmn:flowNodeRef>
        <bpmn:flowNodeRef>Gateway_GuestDeclared</bpmn:flowNodeRef>
        <bpmn:flowNodeRef>Gateway_AssignMerge</bpmn:flowNodeRef>
        <bpmn:flowNodeRef>Task_AssignGuestsToRoom</bpmn:flowNodeRef>
        <bpmn:flowNodeRef>Gateway_InputAssignMerge</bpmn:flowNodeRef>
        <bpmn:flowNodeRef>Task_InputAndAssignGuests</bpmn:flowNodeRef>
        <bpmn:flowNodeRef>Gateway_ApproveMerge</bpmn:flowNodeRef>
        <bpmn:flowNodeRef>Task_ApproveCheckIn</bpmn:flowNodeRef>
        <bpmn:flowNodeRef>Task_ActivateInHouseAndCreateAccess</bpmn:flowNodeRef>
        <bpmn:flowNodeRef>Task_IssueAccessQR</bpmn:flowNodeRef>
        <bpmn:flowNodeRef>Gateway_MoreRooms</bpmn:flowNodeRef>
        <bpmn:flowNodeRef>Gateway_BackTarget</bpmn:flowNodeRef>
        <bpmn:flowNodeRef>Event_BackFromScan</bpmn:flowNodeRef>
        <bpmn:flowNodeRef>Event_BackFromMatch</bpmn:flowNodeRef>
        <bpmn:flowNodeRef>Event_BackFromEdit</bpmn:flowNodeRef>
        <bpmn:flowNodeRef>Event_BackFromAssign</bpmn:flowNodeRef>
        <bpmn:flowNodeRef>Event_BackFromInputAndAssign</bpmn:flowNodeRef>
        <bpmn:flowNodeRef>Event_BackFromApprove</bpmn:flowNodeRef>
      </bpmn:lane>
    </bpmn:laneSet>
    <bpmn:startEvent id="StartEvent_GuestArrives" name="Khách đến quầy lễ tân làm thủ tục check-in">
      <bpmn:outgoing>Flow_Start_To_Classify</bpmn:outgoing>
    </bpmn:startEvent>
    <bpmn:intermediateThrowEvent id="Event_GuestAccessedPWA" name="Khách đã truy cập PWA StayFlow để đăng ký check-in">
      <bpmn:incoming>Flow_SelfDeclare_Yes_To_GuestAccessedPWA</bpmn:incoming>
      <bpmn:outgoing>Flow_GuestAccessedPWA_To_GuestDeclared</bpmn:outgoing>
    </bpmn:intermediateThrowEvent>
    <bpmn:intermediateThrowEvent id="Event_GuestDeclared" name="Khách đã khai báo thông tin cá nhân">
      <bpmn:incoming>Flow_GuestAccessedPWA_To_GuestDeclared</bpmn:incoming>
      <bpmn:outgoing>Flow_GuestDeclared_To_GuestsAdded</bpmn:outgoing>
    </bpmn:intermediateThrowEvent>
    <bpmn:intermediateThrowEvent id="Event_GuestsAdded" name="Khách đã thêm người đi cùng trên cùng máy">
      <bpmn:incoming>Flow_GuestDeclared_To_GuestsAdded</bpmn:incoming>
      <bpmn:outgoing>Flow_GuestsAdded_To_GuestCreatedQR</bpmn:outgoing>
    </bpmn:intermediateThrowEvent>
    <bpmn:intermediateThrowEvent id="Event_GuestCreatedQR" name="Khách đã tạo mã check-in, hệ thống sinh mã QR định danh">
      <bpmn:incoming>Flow_GuestsAdded_To_GuestCreatedQR</bpmn:incoming>
      <bpmn:outgoing>Flow_GuestCreatedQR_To_GuestPresentedQR</bpmn:outgoing>
    </bpmn:intermediateThrowEvent>
    <bpmn:intermediateThrowEvent id="Event_GuestPresentedQR" name="Khách đã xuất trình mã QR tại quầy lễ tân">
      <bpmn:incoming>Flow_GuestCreatedQR_To_GuestPresentedQR</bpmn:incoming>
      <bpmn:outgoing>Flow_GuestPresentedQR_To_ScanMerge</bpmn:outgoing>
    </bpmn:intermediateThrowEvent>
    <bpmn:endEvent id="EndEvent_GuestGrantedAccess" name="Khách được cấp quyền">
      <bpmn:incoming>Flow_MoreRooms_No_To_EndAccess</bpmn:incoming>
    </bpmn:endEvent>
    <bpmn:exclusiveGateway id="Gateway_ClassifyMerge">
      <bpmn:incoming>Flow_Start_To_Classify</bpmn:incoming>
      <bpmn:incoming>Flow_Back_Scan_To_ClassifyMerge</bpmn:incoming>
      <bpmn:outgoing>Flow_ClassifyMerge_To_Classify</bpmn:outgoing>
    </bpmn:exclusiveGateway>
    <bpmn:userTask id="Task_ClassifyGuestFlow" name="Phân loại luồng khách">
      <bpmn:incoming>Flow_ClassifyMerge_To_Classify</bpmn:incoming>
      <bpmn:outgoing>Flow_Classify_To_SelfDeclareGateway</bpmn:outgoing>
    </bpmn:userTask>
    <bpmn:exclusiveGateway id="Gateway_GuestSelfDeclare" name="Khách tự khai báo?" default="Flow_SelfDeclare_No_To_CheckRoomMerge">
      <bpmn:incoming>Flow_Classify_To_SelfDeclareGateway</bpmn:incoming>
      <bpmn:outgoing>Flow_SelfDeclare_Yes_To_GuestAccessedPWA</bpmn:outgoing>
      <bpmn:outgoing>Flow_SelfDeclare_No_To_CheckRoomMerge</bpmn:outgoing>
    </bpmn:exclusiveGateway>
    <bpmn:exclusiveGateway id="Gateway_ScanMerge">
      <bpmn:incoming>Flow_GuestPresentedQR_To_ScanMerge</bpmn:incoming>
      <bpmn:incoming>Flow_Back_Match_To_ScanMerge</bpmn:incoming>
      <bpmn:incoming>Flow_Back_Edit_To_ScanMerge</bpmn:incoming>
      <bpmn:outgoing>Flow_ScanMerge_To_ScanOrEnter</bpmn:outgoing>
    </bpmn:exclusiveGateway>
    <bpmn:userTask id="Task_ScanOrEnterCheckInQR" name="Dùng app StayFlow trên điện thoại quét mã QR, hoặc nhập mã trên Extension để hiển thị thông tin khách">
      <bpmn:incoming>Flow_ScanMerge_To_ScanOrEnter</bpmn:incoming>
      <bpmn:outgoing>Flow_ScanOrEnter_To_CheckInQRJoin</bpmn:outgoing>
    </bpmn:userTask>
    <bpmn:exclusiveGateway id="Gateway_CheckInQRJoin" name="Hợp luồng thông tin khách">
      <bpmn:incoming>Flow_ScanOrEnter_To_CheckInQRJoin</bpmn:incoming>
      <bpmn:outgoing>Flow_CheckInQRJoin_To_MatchInfo</bpmn:outgoing>
    </bpmn:exclusiveGateway>
    <bpmn:userTask id="Task_MatchGuestInfo" name="Đối sánh thông tin trên màn hình với giấy tờ thực tế của khách và thông tin đặt phòng">
      <bpmn:incoming>Flow_CheckInQRJoin_To_MatchInfo</bpmn:incoming>
      <bpmn:outgoing>Flow_MatchInfo_To_InfoValid</bpmn:outgoing>
    </bpmn:userTask>
    <bpmn:exclusiveGateway id="Gateway_InfoValid" name="Thông tin hợp lệ?" default="Flow_InfoValid_To_InfoJoin">
      <bpmn:incoming>Flow_MatchInfo_To_InfoValid</bpmn:incoming>
      <bpmn:outgoing>Flow_InfoInvalid_To_EditInfo</bpmn:outgoing>
      <bpmn:outgoing>Flow_InfoValid_To_InfoJoin</bpmn:outgoing>
    </bpmn:exclusiveGateway>
    <bpmn:userTask id="Task_EditGuestInfo" name="Sửa thông tin khách trực tiếp trên Extension">
      <bpmn:incoming>Flow_InfoInvalid_To_EditInfo</bpmn:incoming>
      <bpmn:outgoing>Flow_EditInfo_To_InfoJoin</bpmn:outgoing>
    </bpmn:userTask>
    <bpmn:exclusiveGateway id="Gateway_InfoJoin" name="Hợp luồng sau đối sánh">
      <bpmn:incoming>Flow_InfoValid_To_InfoJoin</bpmn:incoming>
      <bpmn:incoming>Flow_EditInfo_To_InfoJoin</bpmn:incoming>
      <bpmn:outgoing>Flow_InfoJoin_To_CheckRoom</bpmn:outgoing>
    </bpmn:exclusiveGateway>
    <bpmn:exclusiveGateway id="Gateway_CheckRoomMerge">
      <bpmn:incoming>Flow_SelfDeclare_No_To_CheckRoomMerge</bpmn:incoming>
      <bpmn:incoming>Flow_InfoJoin_To_CheckRoom</bpmn:incoming>
      <bpmn:incoming>Flow_MoreRooms_Yes_To_CheckRoomMerge</bpmn:incoming>
      <bpmn:incoming>Flow_Back_Assign_To_CheckRoomMerge</bpmn:incoming>
      <bpmn:incoming>Flow_Back_InputAndAssign_To_CheckRoomMerge</bpmn:incoming>
      <bpmn:incoming>Flow_BackTarget_CheckRoom_To_CheckRoomMerge</bpmn:incoming>
      <bpmn:outgoing>Flow_CheckRoomMerge_To_CheckRoom</bpmn:outgoing>
    </bpmn:exclusiveGateway>
    <bpmn:userTask id="Task_CheckRoomAndSelect" name="Kiểm tra trạng thái phòng trên hệ thống nội bộ của khách sạn và chọn phòng">
      <bpmn:incoming>Flow_CheckRoomMerge_To_CheckRoom</bpmn:incoming>
      <bpmn:outgoing>Flow_CheckRoom_To_AssignGuests</bpmn:outgoing>
    </bpmn:userTask>
    <bpmn:exclusiveGateway id="Gateway_GuestDeclared" name="Khách đã khai báo?" default="Flow_Declared_No_To_InputAssignMerge">
      <bpmn:incoming>Flow_CheckRoom_To_AssignGuests</bpmn:incoming>
      <bpmn:outgoing>Flow_Declared_Yes_To_AssignMerge</bpmn:outgoing>
      <bpmn:outgoing>Flow_Declared_No_To_InputAssignMerge</bpmn:outgoing>
    </bpmn:exclusiveGateway>
    <bpmn:exclusiveGateway id="Gateway_AssignMerge">
      <bpmn:incoming>Flow_Declared_Yes_To_AssignMerge</bpmn:incoming>
      <bpmn:incoming>Flow_BackTarget_Assign_To_AssignMerge</bpmn:incoming>
      <bpmn:outgoing>Flow_AssignMerge_To_AssignGuests</bpmn:outgoing>
    </bpmn:exclusiveGateway>
    <bpmn:userTask id="Task_AssignGuestsToRoom" name="Gán các khách lưu trú vào phòng đã được chọn">
      <bpmn:incoming>Flow_AssignMerge_To_AssignGuests</bpmn:incoming>
      <bpmn:outgoing>Flow_AssignGuests_To_Approve</bpmn:outgoing>
    </bpmn:userTask>
    <bpmn:exclusiveGateway id="Gateway_InputAssignMerge">
      <bpmn:incoming>Flow_Declared_No_To_InputAssignMerge</bpmn:incoming>
      <bpmn:incoming>Flow_BackTarget_InputAndAssign_To_InputAssignMerge</bpmn:incoming>
      <bpmn:outgoing>Flow_InputAssignMerge_To_InputAndAssign</bpmn:outgoing>
    </bpmn:exclusiveGateway>
    <bpmn:userTask id="Task_InputAndAssignGuests" name="Nhập thông tin khách và gán vào phòng">
      <bpmn:incoming>Flow_InputAssignMerge_To_InputAndAssign</bpmn:incoming>
      <bpmn:outgoing>Flow_InputAndAssign_To_ApproveMerge</bpmn:outgoing>
    </bpmn:userTask>
    <bpmn:exclusiveGateway id="Gateway_ApproveMerge">
      <bpmn:incoming>Flow_AssignGuests_To_Approve</bpmn:incoming>
      <bpmn:incoming>Flow_InputAndAssign_To_ApproveMerge</bpmn:incoming>
      <bpmn:outgoing>Flow_ApproveMerge_To_Approve</bpmn:outgoing>
    </bpmn:exclusiveGateway>
    <bpmn:userTask id="Task_ApproveCheckIn" name="Xác nhận approve check-in trên Extension">
      <bpmn:incoming>Flow_ApproveMerge_To_Approve</bpmn:incoming>
      <bpmn:outgoing>Flow_Approve_To_Activate</bpmn:outgoing>
    </bpmn:userTask>
    <bpmn:serviceTask id="Task_ActivateInHouseAndCreateAccess" name="Kích hoạt trạng thái in-house cho khách và tạo mã truy cập hệ thống cho khách">
      <bpmn:incoming>Flow_Approve_To_Activate</bpmn:incoming>
      <bpmn:outgoing>Flow_Activate_To_IssueAccessQR</bpmn:outgoing>
    </bpmn:serviceTask>
    <bpmn:userTask id="Task_IssueAccessQR" name="Cấp mã QR truy cập hệ thống StayFlow PWA cho khách lưu trú">
      <bpmn:incoming>Flow_Activate_To_IssueAccessQR</bpmn:incoming>
      <bpmn:outgoing>Flow_IssueAccessQR_To_EndAccess</bpmn:outgoing>
    </bpmn:userTask>
    <bpmn:exclusiveGateway id="Gateway_MoreRooms" name="Còn người chưa có phòng?" default="Flow_MoreRooms_No_To_EndAccess">
      <bpmn:incoming>Flow_IssueAccessQR_To_EndAccess</bpmn:incoming>
      <bpmn:outgoing>Flow_MoreRooms_Yes_To_CheckRoomMerge</bpmn:outgoing>
      <bpmn:outgoing>Flow_MoreRooms_No_To_EndAccess</bpmn:outgoing>
    </bpmn:exclusiveGateway>
    <bpmn:exclusiveGateway id="Gateway_BackTarget" name="Về bước nào?" default="Flow_BackTarget_CheckRoom_To_CheckRoomMerge">
      <bpmn:incoming>Flow_Back_Approve_To_BackTarget</bpmn:incoming>
      <bpmn:outgoing>Flow_BackTarget_Assign_To_AssignMerge</bpmn:outgoing>
      <bpmn:outgoing>Flow_BackTarget_InputAndAssign_To_InputAssignMerge</bpmn:outgoing>
      <bpmn:outgoing>Flow_BackTarget_CheckRoom_To_CheckRoomMerge</bpmn:outgoing>
    </bpmn:exclusiveGateway>
    <bpmn:boundaryEvent id="Event_BackFromScan" name="Quay lại" attachedToRef="Task_ScanOrEnterCheckInQR" cancelActivity="true">
      <bpmn:outgoing>Flow_Back_Scan_To_ClassifyMerge</bpmn:outgoing>
    </bpmn:boundaryEvent>
    <bpmn:boundaryEvent id="Event_BackFromMatch" name="Quay lại" attachedToRef="Task_MatchGuestInfo" cancelActivity="true">
      <bpmn:outgoing>Flow_Back_Match_To_ScanMerge</bpmn:outgoing>
    </bpmn:boundaryEvent>
    <bpmn:boundaryEvent id="Event_BackFromEdit" name="Quay lại" attachedToRef="Task_EditGuestInfo" cancelActivity="true">
      <bpmn:outgoing>Flow_Back_Edit_To_ScanMerge</bpmn:outgoing>
    </bpmn:boundaryEvent>
    <bpmn:boundaryEvent id="Event_BackFromAssign" name="Quay lại" attachedToRef="Task_AssignGuestsToRoom" cancelActivity="true">
      <bpmn:outgoing>Flow_Back_Assign_To_CheckRoomMerge</bpmn:outgoing>
    </bpmn:boundaryEvent>
    <bpmn:boundaryEvent id="Event_BackFromInputAndAssign" name="Quay lại" attachedToRef="Task_InputAndAssignGuests" cancelActivity="true">
      <bpmn:outgoing>Flow_Back_InputAndAssign_To_CheckRoomMerge</bpmn:outgoing>
    </bpmn:boundaryEvent>
    <bpmn:boundaryEvent id="Event_BackFromApprove" name="Quay lại" attachedToRef="Task_ApproveCheckIn" cancelActivity="true">
      <bpmn:outgoing>Flow_Back_Approve_To_BackTarget</bpmn:outgoing>
    </bpmn:boundaryEvent>
    <bpmn:sequenceFlow id="Flow_Start_To_Classify" sourceRef="StartEvent_GuestArrives" targetRef="Gateway_ClassifyMerge" />
    <bpmn:sequenceFlow id="Flow_Classify_To_SelfDeclareGateway" sourceRef="Task_ClassifyGuestFlow" targetRef="Gateway_GuestSelfDeclare" />
    <bpmn:sequenceFlow id="Flow_SelfDeclare_Yes_To_GuestAccessedPWA" name="Khách tự khai báo thông qua PWA" sourceRef="Gateway_GuestSelfDeclare" targetRef="Event_GuestAccessedPWA">
      <bpmn:conditionExpression xsi:type="bpmn:tFormalExpression">${selfDeclared}</bpmn:conditionExpression>
    </bpmn:sequenceFlow>
    <bpmn:sequenceFlow id="Flow_SelfDeclare_No_To_CheckRoomMerge" name="Chưa khai báo, lễ tân nhập thay khách" sourceRef="Gateway_GuestSelfDeclare" targetRef="Gateway_CheckRoomMerge" />
    <bpmn:sequenceFlow id="Flow_GuestAccessedPWA_To_GuestDeclared" sourceRef="Event_GuestAccessedPWA" targetRef="Event_GuestDeclared" />
    <bpmn:sequenceFlow id="Flow_GuestDeclared_To_GuestsAdded" sourceRef="Event_GuestDeclared" targetRef="Event_GuestsAdded" />
    <bpmn:sequenceFlow id="Flow_GuestsAdded_To_GuestCreatedQR" sourceRef="Event_GuestsAdded" targetRef="Event_GuestCreatedQR" />
    <bpmn:sequenceFlow id="Flow_GuestCreatedQR_To_GuestPresentedQR" sourceRef="Event_GuestCreatedQR" targetRef="Event_GuestPresentedQR" />
    <bpmn:sequenceFlow id="Flow_GuestPresentedQR_To_ScanMerge" sourceRef="Event_GuestPresentedQR" targetRef="Gateway_ScanMerge" />
    <bpmn:sequenceFlow id="Flow_ScanMerge_To_ScanOrEnter" sourceRef="Gateway_ScanMerge" targetRef="Task_ScanOrEnterCheckInQR" />
    <bpmn:sequenceFlow id="Flow_ScanOrEnter_To_CheckInQRJoin" sourceRef="Task_ScanOrEnterCheckInQR" targetRef="Gateway_CheckInQRJoin" />
    <bpmn:sequenceFlow id="Flow_CheckInQRJoin_To_MatchInfo" sourceRef="Gateway_CheckInQRJoin" targetRef="Task_MatchGuestInfo" />
    <bpmn:sequenceFlow id="Flow_MatchInfo_To_InfoValid" sourceRef="Task_MatchGuestInfo" targetRef="Gateway_InfoValid" />
    <bpmn:sequenceFlow id="Flow_InfoInvalid_To_EditInfo" name="Không hợp lệ" sourceRef="Gateway_InfoValid" targetRef="Task_EditGuestInfo">
      <bpmn:conditionExpression xsi:type="bpmn:tFormalExpression">${!infoValid}</bpmn:conditionExpression>
    </bpmn:sequenceFlow>
    <bpmn:sequenceFlow id="Flow_InfoValid_To_InfoJoin" name="Hợp lệ" sourceRef="Gateway_InfoValid" targetRef="Gateway_InfoJoin" />
    <bpmn:sequenceFlow id="Flow_EditInfo_To_InfoJoin" sourceRef="Task_EditGuestInfo" targetRef="Gateway_InfoJoin" />
    <bpmn:sequenceFlow id="Flow_InfoJoin_To_CheckRoom" sourceRef="Gateway_InfoJoin" targetRef="Gateway_CheckRoomMerge" />
    <bpmn:sequenceFlow id="Flow_CheckRoomMerge_To_CheckRoom" sourceRef="Gateway_CheckRoomMerge" targetRef="Task_CheckRoomAndSelect" />
    <bpmn:sequenceFlow id="Flow_CheckRoom_To_AssignGuests" sourceRef="Task_CheckRoomAndSelect" targetRef="Gateway_GuestDeclared" />
    <bpmn:sequenceFlow id="Flow_Declared_Yes_To_AssignMerge" name="Đã khai báo" sourceRef="Gateway_GuestDeclared" targetRef="Gateway_AssignMerge">
      <bpmn:conditionExpression xsi:type="bpmn:tFormalExpression">${selfDeclared}</bpmn:conditionExpression>
    </bpmn:sequenceFlow>
    <bpmn:sequenceFlow id="Flow_Declared_No_To_InputAssignMerge" name="Nhập tay" sourceRef="Gateway_GuestDeclared" targetRef="Gateway_InputAssignMerge" />
    <bpmn:sequenceFlow id="Flow_AssignMerge_To_AssignGuests" sourceRef="Gateway_AssignMerge" targetRef="Task_AssignGuestsToRoom" />
    <bpmn:sequenceFlow id="Flow_InputAssignMerge_To_InputAndAssign" sourceRef="Gateway_InputAssignMerge" targetRef="Task_InputAndAssignGuests" />
    <bpmn:sequenceFlow id="Flow_AssignGuests_To_Approve" sourceRef="Task_AssignGuestsToRoom" targetRef="Gateway_ApproveMerge" />
    <bpmn:sequenceFlow id="Flow_InputAndAssign_To_ApproveMerge" sourceRef="Task_InputAndAssignGuests" targetRef="Gateway_ApproveMerge" />
    <bpmn:sequenceFlow id="Flow_ApproveMerge_To_Approve" sourceRef="Gateway_ApproveMerge" targetRef="Task_ApproveCheckIn" />
    <bpmn:sequenceFlow id="Flow_Approve_To_Activate" sourceRef="Task_ApproveCheckIn" targetRef="Task_ActivateInHouseAndCreateAccess" />
    <bpmn:sequenceFlow id="Flow_Activate_To_IssueAccessQR" sourceRef="Task_ActivateInHouseAndCreateAccess" targetRef="Task_IssueAccessQR" />
    <bpmn:sequenceFlow id="Flow_IssueAccessQR_To_EndAccess" sourceRef="Task_IssueAccessQR" targetRef="Gateway_MoreRooms" />
    <bpmn:sequenceFlow id="Flow_ClassifyMerge_To_Classify" sourceRef="Gateway_ClassifyMerge" targetRef="Task_ClassifyGuestFlow" />
    <bpmn:sequenceFlow id="Flow_MoreRooms_Yes_To_CheckRoomMerge" name="Có" sourceRef="Gateway_MoreRooms" targetRef="Gateway_CheckRoomMerge">
      <bpmn:conditionExpression xsi:type="bpmn:tFormalExpression">${moreRooms}</bpmn:conditionExpression>
    </bpmn:sequenceFlow>
    <bpmn:sequenceFlow id="Flow_MoreRooms_No_To_EndAccess" name="Không" sourceRef="Gateway_MoreRooms" targetRef="EndEvent_GuestGrantedAccess" />
    <bpmn:sequenceFlow id="Flow_Back_Scan_To_ClassifyMerge" sourceRef="Event_BackFromScan" targetRef="Gateway_ClassifyMerge" />
    <bpmn:sequenceFlow id="Flow_Back_Match_To_ScanMerge" sourceRef="Event_BackFromMatch" targetRef="Gateway_ScanMerge" />
    <bpmn:sequenceFlow id="Flow_Back_Edit_To_ScanMerge" sourceRef="Event_BackFromEdit" targetRef="Gateway_ScanMerge" />
    <bpmn:sequenceFlow id="Flow_Back_Assign_To_CheckRoomMerge" sourceRef="Event_BackFromAssign" targetRef="Gateway_CheckRoomMerge" />
    <bpmn:sequenceFlow id="Flow_Back_InputAndAssign_To_CheckRoomMerge" sourceRef="Event_BackFromInputAndAssign" targetRef="Gateway_CheckRoomMerge" />
    <bpmn:sequenceFlow id="Flow_Back_Approve_To_BackTarget" sourceRef="Event_BackFromApprove" targetRef="Gateway_BackTarget" />
    <bpmn:sequenceFlow id="Flow_BackTarget_Assign_To_AssignMerge" name="Về bước Gán khách" sourceRef="Gateway_BackTarget" targetRef="Gateway_AssignMerge">
      <bpmn:conditionExpression xsi:type="bpmn:tFormalExpression">${backToAssign}</bpmn:conditionExpression>
    </bpmn:sequenceFlow>
    <bpmn:sequenceFlow id="Flow_BackTarget_InputAndAssign_To_InputAssignMerge" name="Về bước Nhập khách" sourceRef="Gateway_BackTarget" targetRef="Gateway_InputAssignMerge">
      <bpmn:conditionExpression xsi:type="bpmn:tFormalExpression">${backToInput}</bpmn:conditionExpression>
    </bpmn:sequenceFlow>
    <bpmn:sequenceFlow id="Flow_BackTarget_CheckRoom_To_CheckRoomMerge" name="Về bước Chọn phòng" sourceRef="Gateway_BackTarget" targetRef="Gateway_CheckRoomMerge" />
  </bpmn:process>
  <bpmndi:BPMNDiagram id="BPMNDiagram_CheckIn">
    <bpmndi:BPMNPlane id="BPMNPlane_CheckIn" bpmnElement="Collaboration_CheckIn">
      <bpmndi:BPMNShape id="Participant_CheckIn_di" bpmnElement="Participant_CheckIn" isHorizontal="true">
        <dc:Bounds x="160" y="60" width="4080" height="800" />
      </bpmndi:BPMNShape>
      <bpmndi:BPMNShape id="Lane_Guest_di" bpmnElement="Lane_Guest" isHorizontal="true">
        <dc:Bounds x="190" y="60" width="4050" height="280" />
      </bpmndi:BPMNShape>
      <bpmndi:BPMNShape id="Lane_Receptionist_di" bpmnElement="Lane_Receptionist" isHorizontal="true">
        <dc:Bounds x="190" y="340" width="4050" height="520" />
      </bpmndi:BPMNShape>
      <bpmndi:BPMNShape id="StartEvent_GuestArrives_di" bpmnElement="StartEvent_GuestArrives">
        <dc:Bounds x="252" y="242" width="36" height="36" />
        <bpmndi:BPMNLabel>
          <dc:Bounds x="215" y="283" width="110" height="42" />
        </bpmndi:BPMNLabel>
      </bpmndi:BPMNShape>
      <bpmndi:BPMNShape id="Event_GuestAccessedPWA_di" bpmnElement="Event_GuestAccessedPWA">
        <dc:Bounds x="732" y="242" width="36" height="36" />
        <bpmndi:BPMNLabel>
          <dc:Bounds x="685" y="283" width="130" height="70" />
        </bpmndi:BPMNLabel>
      </bpmndi:BPMNShape>
      <bpmndi:BPMNShape id="Event_GuestDeclared_di" bpmnElement="Event_GuestDeclared">
        <dc:Bounds x="892" y="242" width="36" height="36" />
        <bpmndi:BPMNLabel>
          <dc:Bounds x="845" y="283" width="130" height="70" />
        </bpmndi:BPMNLabel>
      </bpmndi:BPMNShape>
      <bpmndi:BPMNShape id="Event_GuestsAdded_di" bpmnElement="Event_GuestsAdded">
        <dc:Bounds x="1052" y="242" width="36" height="36" />
        <bpmndi:BPMNLabel>
          <dc:Bounds x="1005" y="283" width="130" height="70" />
        </bpmndi:BPMNLabel>
      </bpmndi:BPMNShape>
      <bpmndi:BPMNShape id="Event_GuestCreatedQR_di" bpmnElement="Event_GuestCreatedQR">
        <dc:Bounds x="1212" y="242" width="36" height="36" />
        <bpmndi:BPMNLabel>
          <dc:Bounds x="1165" y="283" width="130" height="70" />
        </bpmndi:BPMNLabel>
      </bpmndi:BPMNShape>
      <bpmndi:BPMNShape id="Event_GuestPresentedQR_di" bpmnElement="Event_GuestPresentedQR">
        <dc:Bounds x="1372" y="242" width="36" height="36" />
        <bpmndi:BPMNLabel>
          <dc:Bounds x="1325" y="283" width="130" height="70" />
        </bpmndi:BPMNLabel>
      </bpmndi:BPMNShape>
      <bpmndi:BPMNShape id="EndEvent_GuestGrantedAccess_di" bpmnElement="EndEvent_GuestGrantedAccess">
        <dc:Bounds x="4100" y="242" width="36" height="36" />
        <bpmndi:BPMNLabel>
          <dc:Bounds x="4063" y="209" width="110" height="28" />
        </bpmndi:BPMNLabel>
      </bpmndi:BPMNShape>
      <bpmndi:BPMNShape id="Gateway_ClassifyMerge_di" bpmnElement="Gateway_ClassifyMerge" isMarkerVisible="true">
        <dc:Bounds x="330" y="495" width="50" height="50" />
      </bpmndi:BPMNShape>
      <bpmndi:BPMNShape id="Task_ClassifyGuestFlow_di" bpmnElement="Task_ClassifyGuestFlow">
        <dc:Bounds x="420" y="480" width="110" height="80" />
      </bpmndi:BPMNShape>
      <bpmndi:BPMNShape id="Gateway_GuestSelfDeclare_di" bpmnElement="Gateway_GuestSelfDeclare" isMarkerVisible="true">
        <dc:Bounds x="600" y="495" width="50" height="50" />
        <bpmndi:BPMNLabel>
          <dc:Bounds x="655" y="475" width="110" height="14" />
        </bpmndi:BPMNLabel>
      </bpmndi:BPMNShape>
      <bpmndi:BPMNShape id="Gateway_ScanMerge_di" bpmnElement="Gateway_ScanMerge" isMarkerVisible="true">
        <dc:Bounds x="1700" y="495" width="50" height="50" />
      </bpmndi:BPMNShape>
      <bpmndi:BPMNShape id="Task_ScanOrEnterCheckInQR_di" bpmnElement="Task_ScanOrEnterCheckInQR">
        <dc:Bounds x="1790" y="480" width="110" height="80" />
      </bpmndi:BPMNShape>
      <bpmndi:BPMNShape id="Gateway_CheckInQRJoin_di" bpmnElement="Gateway_CheckInQRJoin" isMarkerVisible="true">
        <dc:Bounds x="1960" y="495" width="50" height="50" />
        <bpmndi:BPMNLabel>
          <dc:Bounds x="1935" y="450" width="110" height="28" />
        </bpmndi:BPMNLabel>
      </bpmndi:BPMNShape>
      <bpmndi:BPMNShape id="Task_MatchGuestInfo_di" bpmnElement="Task_MatchGuestInfo">
        <dc:Bounds x="2070" y="480" width="110" height="80" />
      </bpmndi:BPMNShape>
      <bpmndi:BPMNShape id="Gateway_InfoValid_di" bpmnElement="Gateway_InfoValid" isMarkerVisible="true">
        <dc:Bounds x="2240" y="495" width="50" height="50" />
        <bpmndi:BPMNLabel>
          <dc:Bounds x="2210" y="476" width="110" height="14" />
        </bpmndi:BPMNLabel>
      </bpmndi:BPMNShape>
      <bpmndi:BPMNShape id="Task_EditGuestInfo_di" bpmnElement="Task_EditGuestInfo">
        <dc:Bounds x="2350" y="600" width="110" height="80" />
      </bpmndi:BPMNShape>
      <bpmndi:BPMNShape id="Gateway_InfoJoin_di" bpmnElement="Gateway_InfoJoin" isMarkerVisible="true">
        <dc:Bounds x="2560" y="495" width="50" height="50" />
        <bpmndi:BPMNLabel>
          <dc:Bounds x="2530" y="450" width="110" height="28" />
        </bpmndi:BPMNLabel>
      </bpmndi:BPMNShape>
      <bpmndi:BPMNShape id="Gateway_CheckRoomMerge_di" bpmnElement="Gateway_CheckRoomMerge" isMarkerVisible="true">
        <dc:Bounds x="2660" y="495" width="50" height="50" />
      </bpmndi:BPMNShape>
      <bpmndi:BPMNShape id="Task_CheckRoomAndSelect_di" bpmnElement="Task_CheckRoomAndSelect">
        <dc:Bounds x="2770" y="480" width="110" height="80" />
      </bpmndi:BPMNShape>
      <bpmndi:BPMNShape id="Gateway_GuestDeclared_di" bpmnElement="Gateway_GuestDeclared" isMarkerVisible="true">
        <dc:Bounds x="2940" y="495" width="50" height="50" />
        <bpmndi:BPMNLabel>
          <dc:Bounds x="2915" y="450" width="100" height="28" />
        </bpmndi:BPMNLabel>
      </bpmndi:BPMNShape>
      <bpmndi:BPMNShape id="Gateway_AssignMerge_di" bpmnElement="Gateway_AssignMerge" isMarkerVisible="true">
        <dc:Bounds x="3080" y="495" width="50" height="50" />
      </bpmndi:BPMNShape>
      <bpmndi:BPMNShape id="Task_AssignGuestsToRoom_di" bpmnElement="Task_AssignGuestsToRoom">
        <dc:Bounds x="3190" y="480" width="110" height="80" />
      </bpmndi:BPMNShape>
      <bpmndi:BPMNShape id="Gateway_InputAssignMerge_di" bpmnElement="Gateway_InputAssignMerge" isMarkerVisible="true">
        <dc:Bounds x="3080" y="655" width="50" height="50" />
      </bpmndi:BPMNShape>
      <bpmndi:BPMNShape id="Task_InputAndAssignGuests_di" bpmnElement="Task_InputAndAssignGuests">
        <dc:Bounds x="3190" y="640" width="110" height="80" />
      </bpmndi:BPMNShape>
      <bpmndi:BPMNShape id="Gateway_ApproveMerge_di" bpmnElement="Gateway_ApproveMerge" isMarkerVisible="true">
        <dc:Bounds x="3380" y="495" width="50" height="50" />
      </bpmndi:BPMNShape>
      <bpmndi:BPMNShape id="Task_ApproveCheckIn_di" bpmnElement="Task_ApproveCheckIn">
        <dc:Bounds x="3470" y="480" width="110" height="80" />
      </bpmndi:BPMNShape>
      <bpmndi:BPMNShape id="Task_ActivateInHouseAndCreateAccess_di" bpmnElement="Task_ActivateInHouseAndCreateAccess">
        <dc:Bounds x="3640" y="480" width="110" height="80" />
      </bpmndi:BPMNShape>
      <bpmndi:BPMNShape id="Task_IssueAccessQR_di" bpmnElement="Task_IssueAccessQR">
        <dc:Bounds x="3810" y="480" width="110" height="80" />
      </bpmndi:BPMNShape>
      <bpmndi:BPMNShape id="Gateway_MoreRooms_di" bpmnElement="Gateway_MoreRooms" isMarkerVisible="true">
        <dc:Bounds x="3980" y="495" width="50" height="50" />
        <bpmndi:BPMNLabel>
          <dc:Bounds x="3950" y="573" width="110" height="28" />
        </bpmndi:BPMNLabel>
      </bpmndi:BPMNShape>
      <bpmndi:BPMNShape id="Gateway_BackTarget_di" bpmnElement="Gateway_BackTarget" isMarkerVisible="true">
        <dc:Bounds x="3500" y="585" width="50" height="50" />
        <bpmndi:BPMNLabel>
          <dc:Bounds x="3530" y="636" width="90" height="14" />
        </bpmndi:BPMNLabel>
      </bpmndi:BPMNShape>
      <bpmndi:BPMNShape id="Event_BackFromScan_di" bpmnElement="Event_BackFromScan">
        <dc:Bounds x="1827" y="542" width="36" height="36" />
        <bpmndi:BPMNLabel>
          <dc:Bounds x="1865" y="564" width="54" height="14" />
        </bpmndi:BPMNLabel>
      </bpmndi:BPMNShape>
      <bpmndi:BPMNShape id="Event_BackFromMatch_di" bpmnElement="Event_BackFromMatch">
        <dc:Bounds x="2107" y="542" width="36" height="36" />
        <bpmndi:BPMNLabel>
          <dc:Bounds x="2145" y="564" width="54" height="14" />
        </bpmndi:BPMNLabel>
      </bpmndi:BPMNShape>
      <bpmndi:BPMNShape id="Event_BackFromEdit_di" bpmnElement="Event_BackFromEdit">
        <dc:Bounds x="2387" y="662" width="36" height="36" />
        <bpmndi:BPMNLabel>
          <dc:Bounds x="2425" y="684" width="54" height="14" />
        </bpmndi:BPMNLabel>
      </bpmndi:BPMNShape>
      <bpmndi:BPMNShape id="Event_BackFromAssign_di" bpmnElement="Event_BackFromAssign">
        <dc:Bounds x="3227" y="462" width="36" height="36" />
        <bpmndi:BPMNLabel>
          <dc:Bounds x="3265" y="444" width="54" height="14" />
        </bpmndi:BPMNLabel>
      </bpmndi:BPMNShape>
      <bpmndi:BPMNShape id="Event_BackFromInputAndAssign_di" bpmnElement="Event_BackFromInputAndAssign">
        <dc:Bounds x="3227" y="702" width="36" height="36" />
        <bpmndi:BPMNLabel>
          <dc:Bounds x="3265" y="724" width="54" height="14" />
        </bpmndi:BPMNLabel>
      </bpmndi:BPMNShape>
      <bpmndi:BPMNShape id="Event_BackFromApprove_di" bpmnElement="Event_BackFromApprove">
        <dc:Bounds x="3507" y="542" width="36" height="36" />
        <bpmndi:BPMNLabel>
          <dc:Bounds x="3545" y="564" width="54" height="14" />
        </bpmndi:BPMNLabel>
      </bpmndi:BPMNShape>
      <bpmndi:BPMNEdge id="Flow_Start_To_Classify_di" bpmnElement="Flow_Start_To_Classify">
        <di:waypoint x="288" y="260" />
        <di:waypoint x="355" y="260" />
        <di:waypoint x="355" y="495" />
      </bpmndi:BPMNEdge>
      <bpmndi:BPMNEdge id="Flow_Classify_To_SelfDeclareGateway_di" bpmnElement="Flow_Classify_To_SelfDeclareGateway">
        <di:waypoint x="530" y="520" />
        <di:waypoint x="600" y="520" />
      </bpmndi:BPMNEdge>
      <bpmndi:BPMNEdge id="Flow_SelfDeclare_Yes_To_GuestAccessedPWA_di" bpmnElement="Flow_SelfDeclare_Yes_To_GuestAccessedPWA">
        <di:waypoint x="625" y="495" />
        <di:waypoint x="625" y="260" />
        <di:waypoint x="732" y="260" />
        <bpmndi:BPMNLabel>
          <dc:Bounds x="560" y="300" width="60" height="42" />
        </bpmndi:BPMNLabel>
      </bpmndi:BPMNEdge>
      <bpmndi:BPMNEdge id="Flow_SelfDeclare_No_To_CheckRoomMerge_di" bpmnElement="Flow_SelfDeclare_No_To_CheckRoomMerge">
        <di:waypoint x="650" y="520" />
        <di:waypoint x="700" y="520" />
        <di:waypoint x="700" y="385" />
        <di:waypoint x="2685" y="385" />
        <di:waypoint x="2685" y="495" />
        <bpmndi:BPMNLabel>
          <dc:Bounds x="710" y="363" width="220" height="14" />
        </bpmndi:BPMNLabel>
      </bpmndi:BPMNEdge>
      <bpmndi:BPMNEdge id="Flow_GuestAccessedPWA_To_GuestDeclared_di" bpmnElement="Flow_GuestAccessedPWA_To_GuestDeclared">
        <di:waypoint x="768" y="260" />
        <di:waypoint x="892" y="260" />
      </bpmndi:BPMNEdge>
      <bpmndi:BPMNEdge id="Flow_GuestDeclared_To_GuestsAdded_di" bpmnElement="Flow_GuestDeclared_To_GuestsAdded">
        <di:waypoint x="928" y="260" />
        <di:waypoint x="1052" y="260" />
      </bpmndi:BPMNEdge>
      <bpmndi:BPMNEdge id="Flow_GuestsAdded_To_GuestCreatedQR_di" bpmnElement="Flow_GuestsAdded_To_GuestCreatedQR">
        <di:waypoint x="1088" y="260" />
        <di:waypoint x="1212" y="260" />
      </bpmndi:BPMNEdge>
      <bpmndi:BPMNEdge id="Flow_GuestCreatedQR_To_GuestPresentedQR_di" bpmnElement="Flow_GuestCreatedQR_To_GuestPresentedQR">
        <di:waypoint x="1248" y="260" />
        <di:waypoint x="1372" y="260" />
      </bpmndi:BPMNEdge>
      <bpmndi:BPMNEdge id="Flow_GuestPresentedQR_To_ScanMerge_di" bpmnElement="Flow_GuestPresentedQR_To_ScanMerge">
        <di:waypoint x="1408" y="260" />
        <di:waypoint x="1725" y="260" />
        <di:waypoint x="1725" y="495" />
      </bpmndi:BPMNEdge>
      <bpmndi:BPMNEdge id="Flow_ScanMerge_To_ScanOrEnter_di" bpmnElement="Flow_ScanMerge_To_ScanOrEnter">
        <di:waypoint x="1750" y="520" />
        <di:waypoint x="1790" y="520" />
      </bpmndi:BPMNEdge>
      <bpmndi:BPMNEdge id="Flow_ScanOrEnter_To_CheckInQRJoin_di" bpmnElement="Flow_ScanOrEnter_To_CheckInQRJoin">
        <di:waypoint x="1900" y="520" />
        <di:waypoint x="1960" y="520" />
      </bpmndi:BPMNEdge>
      <bpmndi:BPMNEdge id="Flow_CheckInQRJoin_To_MatchInfo_di" bpmnElement="Flow_CheckInQRJoin_To_MatchInfo">
        <di:waypoint x="2010" y="520" />
        <di:waypoint x="2070" y="520" />
      </bpmndi:BPMNEdge>
      <bpmndi:BPMNEdge id="Flow_MatchInfo_To_InfoValid_di" bpmnElement="Flow_MatchInfo_To_InfoValid">
        <di:waypoint x="2180" y="520" />
        <di:waypoint x="2240" y="520" />
      </bpmndi:BPMNEdge>
      <bpmndi:BPMNEdge id="Flow_InfoInvalid_To_EditInfo_di" bpmnElement="Flow_InfoInvalid_To_EditInfo">
        <di:waypoint x="2265" y="545" />
        <di:waypoint x="2265" y="640" />
        <di:waypoint x="2350" y="640" />
        <bpmndi:BPMNLabel>
          <dc:Bounds x="2271" y="570" width="82" height="14" />
        </bpmndi:BPMNLabel>
      </bpmndi:BPMNEdge>
      <bpmndi:BPMNEdge id="Flow_InfoValid_To_InfoJoin_di" bpmnElement="Flow_InfoValid_To_InfoJoin">
        <di:waypoint x="2290" y="520" />
        <di:waypoint x="2560" y="520" />
        <bpmndi:BPMNLabel>
          <dc:Bounds x="2300" y="503" width="46" height="14" />
        </bpmndi:BPMNLabel>
      </bpmndi:BPMNEdge>
      <bpmndi:BPMNEdge id="Flow_EditInfo_To_InfoJoin_di" bpmnElement="Flow_EditInfo_To_InfoJoin">
        <di:waypoint x="2460" y="640" />
        <di:waypoint x="2585" y="640" />
        <di:waypoint x="2585" y="545" />
      </bpmndi:BPMNEdge>
      <bpmndi:BPMNEdge id="Flow_InfoJoin_To_CheckRoom_di" bpmnElement="Flow_InfoJoin_To_CheckRoom">
        <di:waypoint x="2610" y="520" />
        <di:waypoint x="2660" y="520" />
      </bpmndi:BPMNEdge>
      <bpmndi:BPMNEdge id="Flow_CheckRoomMerge_To_CheckRoom_di" bpmnElement="Flow_CheckRoomMerge_To_CheckRoom">
        <di:waypoint x="2710" y="520" />
        <di:waypoint x="2770" y="520" />
      </bpmndi:BPMNEdge>
      <bpmndi:BPMNEdge id="Flow_CheckRoom_To_AssignGuests_di" bpmnElement="Flow_CheckRoom_To_AssignGuests">
        <di:waypoint x="2880" y="520" />
        <di:waypoint x="2940" y="520" />
      </bpmndi:BPMNEdge>
      <bpmndi:BPMNEdge id="Flow_Declared_Yes_To_AssignMerge_di" bpmnElement="Flow_Declared_Yes_To_AssignMerge">
        <di:waypoint x="2990" y="520" />
        <di:waypoint x="3080" y="520" />
        <bpmndi:BPMNLabel>
          <dc:Bounds x="2994" y="500" width="80" height="14" />
        </bpmndi:BPMNLabel>
      </bpmndi:BPMNEdge>
      <bpmndi:BPMNEdge id="Flow_Declared_No_To_InputAssignMerge_di" bpmnElement="Flow_Declared_No_To_InputAssignMerge">
        <di:waypoint x="2965" y="545" />
        <di:waypoint x="2965" y="680" />
        <di:waypoint x="3080" y="680" />
        <bpmndi:BPMNLabel>
          <dc:Bounds x="2971" y="600" width="60" height="14" />
        </bpmndi:BPMNLabel>
      </bpmndi:BPMNEdge>
      <bpmndi:BPMNEdge id="Flow_AssignMerge_To_AssignGuests_di" bpmnElement="Flow_AssignMerge_To_AssignGuests">
        <di:waypoint x="3130" y="520" />
        <di:waypoint x="3190" y="520" />
      </bpmndi:BPMNEdge>
      <bpmndi:BPMNEdge id="Flow_InputAssignMerge_To_InputAndAssign_di" bpmnElement="Flow_InputAssignMerge_To_InputAndAssign">
        <di:waypoint x="3130" y="680" />
        <di:waypoint x="3190" y="680" />
      </bpmndi:BPMNEdge>
      <bpmndi:BPMNEdge id="Flow_AssignGuests_To_Approve_di" bpmnElement="Flow_AssignGuests_To_Approve">
        <di:waypoint x="3300" y="520" />
        <di:waypoint x="3380" y="520" />
      </bpmndi:BPMNEdge>
      <bpmndi:BPMNEdge id="Flow_InputAndAssign_To_ApproveMerge_di" bpmnElement="Flow_InputAndAssign_To_ApproveMerge">
        <di:waypoint x="3300" y="680" />
        <di:waypoint x="3405" y="680" />
        <di:waypoint x="3405" y="545" />
      </bpmndi:BPMNEdge>
      <bpmndi:BPMNEdge id="Flow_ApproveMerge_To_Approve_di" bpmnElement="Flow_ApproveMerge_To_Approve">
        <di:waypoint x="3430" y="520" />
        <di:waypoint x="3470" y="520" />
      </bpmndi:BPMNEdge>
      <bpmndi:BPMNEdge id="Flow_Approve_To_Activate_di" bpmnElement="Flow_Approve_To_Activate">
        <di:waypoint x="3580" y="520" />
        <di:waypoint x="3640" y="520" />
      </bpmndi:BPMNEdge>
      <bpmndi:BPMNEdge id="Flow_Activate_To_IssueAccessQR_di" bpmnElement="Flow_Activate_To_IssueAccessQR">
        <di:waypoint x="3750" y="520" />
        <di:waypoint x="3810" y="520" />
      </bpmndi:BPMNEdge>
      <bpmndi:BPMNEdge id="Flow_IssueAccessQR_To_EndAccess_di" bpmnElement="Flow_IssueAccessQR_To_EndAccess">
        <di:waypoint x="3920" y="520" />
        <di:waypoint x="3980" y="520" />
      </bpmndi:BPMNEdge>
      <bpmndi:BPMNEdge id="Flow_ClassifyMerge_To_Classify_di" bpmnElement="Flow_ClassifyMerge_To_Classify">
        <di:waypoint x="380" y="520" />
        <di:waypoint x="420" y="520" />
      </bpmndi:BPMNEdge>
      <bpmndi:BPMNEdge id="Flow_MoreRooms_Yes_To_CheckRoomMerge_di" bpmnElement="Flow_MoreRooms_Yes_To_CheckRoomMerge">
        <di:waypoint x="4005" y="495" />
        <di:waypoint x="4005" y="360" />
        <di:waypoint x="2685" y="360" />
        <di:waypoint x="2685" y="495" />
        <bpmndi:BPMNLabel>
          <dc:Bounds x="4011" y="367" width="22" height="14" />
        </bpmndi:BPMNLabel>
      </bpmndi:BPMNEdge>
      <bpmndi:BPMNEdge id="Flow_MoreRooms_No_To_EndAccess_di" bpmnElement="Flow_MoreRooms_No_To_EndAccess">
        <di:waypoint x="4030" y="520" />
        <di:waypoint x="4118" y="520" />
        <di:waypoint x="4118" y="278" />
        <bpmndi:BPMNLabel>
          <dc:Bounds x="4036" y="503" width="40" height="14" />
        </bpmndi:BPMNLabel>
      </bpmndi:BPMNEdge>
      <bpmndi:BPMNEdge id="Flow_Back_Scan_To_ClassifyMerge_di" bpmnElement="Flow_Back_Scan_To_ClassifyMerge">
        <di:waypoint x="1845" y="578" />
        <di:waypoint x="1845" y="800" />
        <di:waypoint x="310" y="800" />
        <di:waypoint x="310" y="520" />
        <di:waypoint x="330" y="520" />
      </bpmndi:BPMNEdge>
      <bpmndi:BPMNEdge id="Flow_Back_Match_To_ScanMerge_di" bpmnElement="Flow_Back_Match_To_ScanMerge">
        <di:waypoint x="2125" y="578" />
        <di:waypoint x="2125" y="720" />
        <di:waypoint x="1725" y="720" />
        <di:waypoint x="1725" y="545" />
      </bpmndi:BPMNEdge>
      <bpmndi:BPMNEdge id="Flow_Back_Edit_To_ScanMerge_di" bpmnElement="Flow_Back_Edit_To_ScanMerge">
        <di:waypoint x="2405" y="698" />
        <di:waypoint x="2405" y="780" />
        <di:waypoint x="1725" y="780" />
        <di:waypoint x="1725" y="545" />
      </bpmndi:BPMNEdge>
      <bpmndi:BPMNEdge id="Flow_Back_Assign_To_CheckRoomMerge_di" bpmnElement="Flow_Back_Assign_To_CheckRoomMerge">
        <di:waypoint x="3245" y="462" />
        <di:waypoint x="3245" y="410" />
        <di:waypoint x="2685" y="410" />
        <di:waypoint x="2685" y="495" />
      </bpmndi:BPMNEdge>
      <bpmndi:BPMNEdge id="Flow_Back_InputAndAssign_To_CheckRoomMerge_di" bpmnElement="Flow_Back_InputAndAssign_To_CheckRoomMerge">
        <di:waypoint x="3245" y="738" />
        <di:waypoint x="3245" y="790" />
        <di:waypoint x="2685" y="790" />
        <di:waypoint x="2685" y="545" />
      </bpmndi:BPMNEdge>
      <bpmndi:BPMNEdge id="Flow_Back_Approve_To_BackTarget_di" bpmnElement="Flow_Back_Approve_To_BackTarget">
        <di:waypoint x="3525" y="578" />
        <di:waypoint x="3525" y="585" />
      </bpmndi:BPMNEdge>
      <bpmndi:BPMNEdge id="Flow_BackTarget_Assign_To_AssignMerge_di" bpmnElement="Flow_BackTarget_Assign_To_AssignMerge">
        <di:waypoint x="3500" y="610" />
        <di:waypoint x="3105" y="610" />
        <di:waypoint x="3105" y="545" />
        <bpmndi:BPMNLabel>
          <dc:Bounds x="3320" y="592" width="120" height="14" />
        </bpmndi:BPMNLabel>
      </bpmndi:BPMNEdge>
      <bpmndi:BPMNEdge id="Flow_BackTarget_InputAndAssign_To_InputAssignMerge_di" bpmnElement="Flow_BackTarget_InputAndAssign_To_InputAssignMerge">
        <di:waypoint x="3525" y="635" />
        <di:waypoint x="3525" y="752" />
        <di:waypoint x="3105" y="752" />
        <di:waypoint x="3105" y="705" />
        <bpmndi:BPMNLabel>
          <dc:Bounds x="3340" y="756" width="130" height="14" />
        </bpmndi:BPMNLabel>
      </bpmndi:BPMNEdge>
      <bpmndi:BPMNEdge id="Flow_BackTarget_CheckRoom_To_CheckRoomMerge_di" bpmnElement="Flow_BackTarget_CheckRoom_To_CheckRoomMerge">
        <di:waypoint x="3550" y="610" />
        <di:waypoint x="3660" y="610" />
        <di:waypoint x="3660" y="825" />
        <di:waypoint x="2685" y="825" />
        <di:waypoint x="2685" y="545" />
        <bpmndi:BPMNLabel>
          <dc:Bounds x="3260" y="828" width="130" height="14" />
        </bpmndi:BPMNLabel>
      </bpmndi:BPMNEdge>
    </bpmndi:BPMNPlane>
  </bpmndi:BPMNDiagram>
</bpmn:definitions>$bpmn$,
 'Nhận phòng',
 'Khách khai báo trên PWA trước khi đến hoặc lễ tân nhập tại quầy, lễ tân đối chiếu và sửa thông tin, chọn phòng, gán khách, duyệt nhận phòng và cấp mã QR; mỗi lượt khách đến một case, mỗi bước có thể quay lại bước trước.',
 true, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP)
ON CONFLICT (id, version) DO NOTHING;

-- 0.1.32 (checkout process version 2) Checkout process version 2: the model the desk's and the guest's screens report steps
-- against. It is version 1 with every element id kept, plus "Quay lại" on the invoice step (an interrupting boundary event
-- that sends the token back to the charges summary, through the new merge "Vào bước tổng hợp chi phí" that the inspection
-- merge now also leaves by), and the key hand-back moved to the reception lane: the receptionist ticks that the key is back,
-- so the step is reported from the desk's screen. Version 1 stays for the cases it already holds; a model is never edited,
-- a change is a new version. Version 2 becomes the active one (one active version per process).
UPDATE bpmn_processes
SET is_active = false, updated_at = CURRENT_TIMESTAMP
WHERE id = 'Process_Checkout' AND version = 1 AND is_active;

INSERT INTO bpmn_processes (id, version, bpmn_file, name, description, is_active, created_at, updated_at) VALUES
('Process_Checkout', 2, $bpmn$<?xml version="1.0" encoding="UTF-8"?>
<bpmn:definitions xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance" xmlns:bpmn="http://www.omg.org/spec/BPMN/20100524/MODEL" xmlns:bpmndi="http://www.omg.org/spec/BPMN/20100524/DI" xmlns:dc="http://www.omg.org/spec/DD/20100524/DC" xmlns:di="http://www.omg.org/spec/DD/20100524/DI" id="Definitions_Checkout" targetNamespace="https://stayflow.diid.vn/bpmn/checkout">
  <bpmn:collaboration id="Collaboration_Checkout">
    <bpmn:participant id="Participant_Checkout" name="Quy trình checkout" processRef="Process_Checkout" />
  </bpmn:collaboration>
  <bpmn:process id="Process_Checkout" name="Quy trình checkout" isExecutable="false">
    <bpmn:laneSet id="LaneSet_Checkout">
      <bpmn:lane id="Lane_Housekeeping" name="Buồng phòng">
        <bpmn:flowNodeRef>Task_BroadcastHousekeeping</bpmn:flowNodeRef>
        <bpmn:flowNodeRef>Gateway_WaitFirstAssignment</bpmn:flowNodeRef>
        <bpmn:flowNodeRef>Event_AssignedFirst</bpmn:flowNodeRef>
        <bpmn:flowNodeRef>Event_ReminderDue</bpmn:flowNodeRef>
        <bpmn:flowNodeRef>Task_SendReminder</bpmn:flowNodeRef>
        <bpmn:flowNodeRef>Gateway_WaitSecondAssignment</bpmn:flowNodeRef>
        <bpmn:flowNodeRef>Event_AssignedSecond</bpmn:flowNodeRef>
        <bpmn:flowNodeRef>Event_EscalationDue</bpmn:flowNodeRef>
        <bpmn:flowNodeRef>Gateway_MergeAssignment</bpmn:flowNodeRef>
        <bpmn:flowNodeRef>Task_CheckRoom</bpmn:flowNodeRef>
      </bpmn:lane>
      <bpmn:lane id="Lane_Reception" name="Lễ tân">
        <bpmn:flowNodeRef>Gateway_CheckoutTrigger</bpmn:flowNodeRef>
        <bpmn:flowNodeRef>Task_ReceptionInitiate</bpmn:flowNodeRef>
        <bpmn:flowNodeRef>Task_ReceptionCheckOutRoom</bpmn:flowNodeRef>
        <bpmn:flowNodeRef>Gateway_MergeTrigger</bpmn:flowNodeRef>
        <bpmn:flowNodeRef>Gateway_InspectionRequired</bpmn:flowNodeRef>
        <bpmn:flowNodeRef>Task_NotifyReception</bpmn:flowNodeRef>
        <bpmn:flowNodeRef>Task_ReceptionAssign</bpmn:flowNodeRef>
        <bpmn:flowNodeRef>Gateway_ReceptionDecision</bpmn:flowNodeRef>
        <bpmn:flowNodeRef>Gateway_MergeInspection</bpmn:flowNodeRef>
        <bpmn:flowNodeRef>Gateway_MergeSummarize</bpmn:flowNodeRef>
        <bpmn:flowNodeRef>Task_SummarizeCharges</bpmn:flowNodeRef>
        <bpmn:flowNodeRef>Gateway_CheckoutScope</bpmn:flowNodeRef>
        <bpmn:flowNodeRef>Task_PrintInvoiceConfirm</bpmn:flowNodeRef>
        <bpmn:flowNodeRef>Event_BackFromInvoice</bpmn:flowNodeRef>
        <bpmn:flowNodeRef>Gateway_Balance</bpmn:flowNodeRef>
        <bpmn:flowNodeRef>Task_TransferToReceivable</bpmn:flowNodeRef>
        <bpmn:flowNodeRef>Task_CollectPayment</bpmn:flowNodeRef>
        <bpmn:flowNodeRef>Task_RefundPayment</bpmn:flowNodeRef>
        <bpmn:flowNodeRef>Gateway_MergePayment</bpmn:flowNodeRef>
        <bpmn:flowNodeRef>Task_ReturnKey</bpmn:flowNodeRef>
        <bpmn:flowNodeRef>Task_FinalizeCheckout</bpmn:flowNodeRef>
        <bpmn:flowNodeRef>Task_RequestEinvoiceDraft</bpmn:flowNodeRef>
        <bpmn:flowNodeRef>Gateway_MergeScope</bpmn:flowNodeRef>
        <bpmn:flowNodeRef>Task_UpdateRoomNeedCleaning</bpmn:flowNodeRef>
        <bpmn:flowNodeRef>End_Checkout</bpmn:flowNodeRef>
      </bpmn:lane>
      <bpmn:lane id="Lane_Guest" name="Khách lưu trú">
        <bpmn:flowNodeRef>Start_CheckoutRequest</bpmn:flowNodeRef>
        <bpmn:flowNodeRef>Task_GuestRequestPWA</bpmn:flowNodeRef>
      </bpmn:lane>
    </bpmn:laneSet>
    <bpmn:startEvent id="Start_CheckoutRequest" name="Phát sinh nhu cầu trả phòng">
      <bpmn:outgoing>Flow_24</bpmn:outgoing>
    </bpmn:startEvent>
    <bpmn:userTask id="Task_GuestRequestPWA" name="Khách yêu cầu checkout trên PWA APP">
      <bpmn:incoming>Flow_01</bpmn:incoming>
      <bpmn:outgoing>Flow_27</bpmn:outgoing>
    </bpmn:userTask>
    <bpmn:manualTask id="Task_ReturnKey" name="Trả thẻ phòng / chìa khóa">
      <bpmn:incoming>Flow_21</bpmn:incoming>
      <bpmn:outgoing>Flow_22</bpmn:outgoing>
    </bpmn:manualTask>
    <bpmn:exclusiveGateway id="Gateway_CheckoutTrigger" name="Ai khởi tạo checkout?" default="Flow_25">
      <bpmn:incoming>Flow_24</bpmn:incoming>
      <bpmn:outgoing>Flow_01</bpmn:outgoing>
      <bpmn:outgoing>Flow_25</bpmn:outgoing>
      <bpmn:outgoing>Flow_26</bpmn:outgoing>
    </bpmn:exclusiveGateway>
    <bpmn:userTask id="Task_ReceptionInitiate" name="Lễ tân khởi tạo checkout cả booking trên Extension">
      <bpmn:incoming>Flow_25</bpmn:incoming>
      <bpmn:outgoing>Flow_28</bpmn:outgoing>
    </bpmn:userTask>
    <bpmn:userTask id="Task_ReceptionCheckOutRoom" name="Lễ tân trả riêng một phòng trên Extension">
      <bpmn:incoming>Flow_26</bpmn:incoming>
      <bpmn:outgoing>Flow_29</bpmn:outgoing>
    </bpmn:userTask>
    <bpmn:exclusiveGateway id="Gateway_MergeTrigger" name="Hợp luồng khởi tạo">
      <bpmn:incoming>Flow_27</bpmn:incoming>
      <bpmn:incoming>Flow_28</bpmn:incoming>
      <bpmn:incoming>Flow_29</bpmn:incoming>
      <bpmn:outgoing>Flow_30</bpmn:outgoing>
    </bpmn:exclusiveGateway>
    <bpmn:exclusiveGateway id="Gateway_InspectionRequired" name="Cần kiểm tra phòng trước checkout?" default="Flow_31">
      <bpmn:incoming>Flow_30</bpmn:incoming>
      <bpmn:outgoing>Flow_02</bpmn:outgoing>
      <bpmn:outgoing>Flow_31</bpmn:outgoing>
    </bpmn:exclusiveGateway>
    <bpmn:serviceTask id="Task_NotifyReception" name="Đẩy thông báo lên lễ tân và yêu cầu chủ động chọn người">
      <bpmn:incoming>Flow_12</bpmn:incoming>
      <bpmn:outgoing>Flow_13</bpmn:outgoing>
    </bpmn:serviceTask>
    <bpmn:userTask id="Task_ReceptionAssign" name="Lễ tân chỉ định người nhận nhiệm vụ hoặc tự xác nhận đã kiểm tra">
      <bpmn:incoming>Flow_13</bpmn:incoming>
      <bpmn:outgoing>Flow_32</bpmn:outgoing>
    </bpmn:userTask>
    <bpmn:exclusiveGateway id="Gateway_ReceptionDecision" name="Lễ tân tự xác nhận đã kiểm tra?" default="Flow_14">
      <bpmn:incoming>Flow_32</bpmn:incoming>
      <bpmn:outgoing>Flow_14</bpmn:outgoing>
      <bpmn:outgoing>Flow_33</bpmn:outgoing>
    </bpmn:exclusiveGateway>
    <bpmn:exclusiveGateway id="Gateway_MergeInspection" name="Đã kiểm tra xong">
      <bpmn:incoming>Flow_31</bpmn:incoming>
      <bpmn:incoming>Flow_33</bpmn:incoming>
      <bpmn:incoming>Flow_15</bpmn:incoming>
      <bpmn:outgoing>Flow_InspectionMerge_To_SummarizeMerge</bpmn:outgoing>
    </bpmn:exclusiveGateway>
    <bpmn:exclusiveGateway id="Gateway_MergeSummarize" name="Vào bước tổng hợp chi phí">
      <bpmn:incoming>Flow_InspectionMerge_To_SummarizeMerge</bpmn:incoming>
      <bpmn:incoming>Flow_Back_Invoice_To_SummarizeMerge</bpmn:incoming>
      <bpmn:outgoing>Flow_35</bpmn:outgoing>
    </bpmn:exclusiveGateway>
    <bpmn:userTask id="Task_SummarizeCharges" name="Tổng hợp chi phí phát sinh">
      <bpmn:incoming>Flow_35</bpmn:incoming>
      <bpmn:outgoing>Flow_16</bpmn:outgoing>
    </bpmn:userTask>
    <bpmn:exclusiveGateway id="Gateway_CheckoutScope" name="Trả riêng một phòng?" default="Flow_17">
      <bpmn:incoming>Flow_16</bpmn:incoming>
      <bpmn:outgoing>Flow_17</bpmn:outgoing>
      <bpmn:outgoing>Flow_36</bpmn:outgoing>
    </bpmn:exclusiveGateway>
    <bpmn:userTask id="Task_PrintInvoiceConfirm" name="In hóa đơn và xác nhận với khách">
      <bpmn:incoming>Flow_17</bpmn:incoming>
      <bpmn:outgoing>Flow_37</bpmn:outgoing>
    </bpmn:userTask>
    <bpmn:boundaryEvent id="Event_BackFromInvoice" name="Quay lại" attachedToRef="Task_PrintInvoiceConfirm" cancelActivity="true">
      <bpmn:outgoing>Flow_Back_Invoice_To_SummarizeMerge</bpmn:outgoing>
    </bpmn:boundaryEvent>
    <bpmn:exclusiveGateway id="Gateway_Balance" name="Số dư folio?" default="Flow_20">
      <bpmn:incoming>Flow_37</bpmn:incoming>
      <bpmn:outgoing>Flow_18</bpmn:outgoing>
      <bpmn:outgoing>Flow_38</bpmn:outgoing>
      <bpmn:outgoing>Flow_39</bpmn:outgoing>
      <bpmn:outgoing>Flow_20</bpmn:outgoing>
    </bpmn:exclusiveGateway>
    <bpmn:userTask id="Task_TransferToReceivable" name="Chuyển số dư sang công nợ của bên thanh toán">
      <bpmn:incoming>Flow_38</bpmn:incoming>
      <bpmn:outgoing>Flow_40</bpmn:outgoing>
    </bpmn:userTask>
    <bpmn:userTask id="Task_CollectPayment" name="Thu số dư còn lại của khách">
      <bpmn:incoming>Flow_18</bpmn:incoming>
      <bpmn:outgoing>Flow_19</bpmn:outgoing>
    </bpmn:userTask>
    <bpmn:userTask id="Task_RefundPayment" name="Hoàn tiền thừa cho khách">
      <bpmn:incoming>Flow_39</bpmn:incoming>
      <bpmn:outgoing>Flow_41</bpmn:outgoing>
    </bpmn:userTask>
    <bpmn:exclusiveGateway id="Gateway_MergePayment" name="Folio đã quyết toán">
      <bpmn:incoming>Flow_20</bpmn:incoming>
      <bpmn:incoming>Flow_19</bpmn:incoming>
      <bpmn:incoming>Flow_40</bpmn:incoming>
      <bpmn:incoming>Flow_41</bpmn:incoming>
      <bpmn:outgoing>Flow_21</bpmn:outgoing>
    </bpmn:exclusiveGateway>
    <bpmn:userTask id="Task_FinalizeCheckout" name="Hoàn tất checkout trên Extension">
      <bpmn:incoming>Flow_22</bpmn:incoming>
      <bpmn:outgoing>Flow_42</bpmn:outgoing>
    </bpmn:userTask>
    <bpmn:serviceTask id="Task_RequestEinvoiceDraft" name="Yêu cầu lập hóa đơn điện tử nháp">
      <bpmn:incoming>Flow_42</bpmn:incoming>
      <bpmn:outgoing>Flow_43</bpmn:outgoing>
    </bpmn:serviceTask>
    <bpmn:exclusiveGateway id="Gateway_MergeScope" name="Hợp luồng phạm vi trả phòng">
      <bpmn:incoming>Flow_36</bpmn:incoming>
      <bpmn:incoming>Flow_43</bpmn:incoming>
      <bpmn:outgoing>Flow_44</bpmn:outgoing>
    </bpmn:exclusiveGateway>
    <bpmn:serviceTask id="Task_UpdateRoomNeedCleaning" name="Cập nhật trạng thái phòng thành &quot;cần dọn&quot;">
      <bpmn:incoming>Flow_44</bpmn:incoming>
      <bpmn:outgoing>Flow_23</bpmn:outgoing>
    </bpmn:serviceTask>
    <bpmn:endEvent id="End_Checkout" name="Hoàn tất checkout">
      <bpmn:incoming>Flow_23</bpmn:incoming>
    </bpmn:endEvent>
    <bpmn:serviceTask id="Task_BroadcastHousekeeping" name="Broadcast tới ban buồng phòng">
      <bpmn:incoming>Flow_02</bpmn:incoming>
      <bpmn:outgoing>Flow_03</bpmn:outgoing>
    </bpmn:serviceTask>
    <bpmn:eventBasedGateway id="Gateway_WaitFirstAssignment" name="Chờ người nhận nhiệm vụ">
      <bpmn:incoming>Flow_03</bpmn:incoming>
      <bpmn:outgoing>Flow_04</bpmn:outgoing>
      <bpmn:outgoing>Flow_05</bpmn:outgoing>
    </bpmn:eventBasedGateway>
    <bpmn:intermediateCatchEvent id="Event_AssignedFirst" name="Có người nhận">
      <bpmn:incoming>Flow_04</bpmn:incoming>
      <bpmn:outgoing>Flow_06</bpmn:outgoing>
      <bpmn:messageEventDefinition id="MessageEventDefinition_AssignedFirst" />
    </bpmn:intermediateCatchEvent>
    <bpmn:intermediateCatchEvent id="Event_ReminderDue" name="Đến hạn nhắc việc (mặc định 5 phút)">
      <bpmn:incoming>Flow_05</bpmn:incoming>
      <bpmn:outgoing>Flow_07</bpmn:outgoing>
      <bpmn:timerEventDefinition id="TimerEventDefinition_ReminderDue">
        <bpmn:timeDuration xsi:type="bpmn:tFormalExpression">PT5M</bpmn:timeDuration>
      </bpmn:timerEventDefinition>
    </bpmn:intermediateCatchEvent>
    <bpmn:serviceTask id="Task_SendReminder" name="Phát thông báo tới ban buồng phòng">
      <bpmn:incoming>Flow_07</bpmn:incoming>
      <bpmn:outgoing>Flow_08</bpmn:outgoing>
    </bpmn:serviceTask>
    <bpmn:eventBasedGateway id="Gateway_WaitSecondAssignment" name="Tiếp tục chờ người nhận nhiệm vụ">
      <bpmn:incoming>Flow_08</bpmn:incoming>
      <bpmn:outgoing>Flow_09</bpmn:outgoing>
      <bpmn:outgoing>Flow_10</bpmn:outgoing>
    </bpmn:eventBasedGateway>
    <bpmn:intermediateCatchEvent id="Event_AssignedSecond" name="Có người nhận">
      <bpmn:incoming>Flow_09</bpmn:incoming>
      <bpmn:outgoing>Flow_11</bpmn:outgoing>
      <bpmn:messageEventDefinition id="MessageEventDefinition_AssignedSecond" />
    </bpmn:intermediateCatchEvent>
    <bpmn:intermediateCatchEvent id="Event_EscalationDue" name="Đến hạn chuyển lễ tân (mặc định thêm 5 phút)">
      <bpmn:incoming>Flow_10</bpmn:incoming>
      <bpmn:outgoing>Flow_12</bpmn:outgoing>
      <bpmn:timerEventDefinition id="TimerEventDefinition_EscalationDue">
        <bpmn:timeDuration xsi:type="bpmn:tFormalExpression">PT5M</bpmn:timeDuration>
      </bpmn:timerEventDefinition>
    </bpmn:intermediateCatchEvent>
    <bpmn:exclusiveGateway id="Gateway_MergeAssignment" name="Đã có người kiểm tra">
      <bpmn:incoming>Flow_06</bpmn:incoming>
      <bpmn:incoming>Flow_11</bpmn:incoming>
      <bpmn:incoming>Flow_14</bpmn:incoming>
      <bpmn:outgoing>Flow_34</bpmn:outgoing>
    </bpmn:exclusiveGateway>
    <bpmn:userTask id="Task_CheckRoom" name="Tiến hành kiểm tra phòng, báo cáo và chọn nút hoàn thành">
      <bpmn:incoming>Flow_34</bpmn:incoming>
      <bpmn:outgoing>Flow_15</bpmn:outgoing>
    </bpmn:userTask>
    <bpmn:sequenceFlow id="Flow_24" sourceRef="Start_CheckoutRequest" targetRef="Gateway_CheckoutTrigger" />
    <bpmn:sequenceFlow id="Flow_01" name="Khách yêu cầu trên PWA" sourceRef="Gateway_CheckoutTrigger" targetRef="Task_GuestRequestPWA">
      <bpmn:conditionExpression xsi:type="bpmn:tFormalExpression">${trigger == 'GUEST'}</bpmn:conditionExpression>
    </bpmn:sequenceFlow>
    <bpmn:sequenceFlow id="Flow_25" name="Lễ tân" sourceRef="Gateway_CheckoutTrigger" targetRef="Task_ReceptionInitiate" />
    <bpmn:sequenceFlow id="Flow_26" name="Trả riêng một phòng" sourceRef="Gateway_CheckoutTrigger" targetRef="Task_ReceptionCheckOutRoom">
      <bpmn:conditionExpression xsi:type="bpmn:tFormalExpression">${trigger == 'ROOM'}</bpmn:conditionExpression>
    </bpmn:sequenceFlow>
    <bpmn:sequenceFlow id="Flow_27" sourceRef="Task_GuestRequestPWA" targetRef="Gateway_MergeTrigger" />
    <bpmn:sequenceFlow id="Flow_28" sourceRef="Task_ReceptionInitiate" targetRef="Gateway_MergeTrigger" />
    <bpmn:sequenceFlow id="Flow_29" sourceRef="Task_ReceptionCheckOutRoom" targetRef="Gateway_MergeTrigger" />
    <bpmn:sequenceFlow id="Flow_30" sourceRef="Gateway_MergeTrigger" targetRef="Gateway_InspectionRequired" />
    <bpmn:sequenceFlow id="Flow_02" name="Có" sourceRef="Gateway_InspectionRequired" targetRef="Task_BroadcastHousekeeping">
      <bpmn:conditionExpression xsi:type="bpmn:tFormalExpression">${inspectionRequired}</bpmn:conditionExpression>
    </bpmn:sequenceFlow>
    <bpmn:sequenceFlow id="Flow_31" name="Không" sourceRef="Gateway_InspectionRequired" targetRef="Gateway_MergeInspection" />
    <bpmn:sequenceFlow id="Flow_03" sourceRef="Task_BroadcastHousekeeping" targetRef="Gateway_WaitFirstAssignment" />
    <bpmn:sequenceFlow id="Flow_04" sourceRef="Gateway_WaitFirstAssignment" targetRef="Event_AssignedFirst" />
    <bpmn:sequenceFlow id="Flow_05" sourceRef="Gateway_WaitFirstAssignment" targetRef="Event_ReminderDue" />
    <bpmn:sequenceFlow id="Flow_07" sourceRef="Event_ReminderDue" targetRef="Task_SendReminder" />
    <bpmn:sequenceFlow id="Flow_08" sourceRef="Task_SendReminder" targetRef="Gateway_WaitSecondAssignment" />
    <bpmn:sequenceFlow id="Flow_09" sourceRef="Gateway_WaitSecondAssignment" targetRef="Event_AssignedSecond" />
    <bpmn:sequenceFlow id="Flow_10" sourceRef="Gateway_WaitSecondAssignment" targetRef="Event_EscalationDue" />
    <bpmn:sequenceFlow id="Flow_12" sourceRef="Event_EscalationDue" targetRef="Task_NotifyReception" />
    <bpmn:sequenceFlow id="Flow_13" sourceRef="Task_NotifyReception" targetRef="Task_ReceptionAssign" />
    <bpmn:sequenceFlow id="Flow_32" sourceRef="Task_ReceptionAssign" targetRef="Gateway_ReceptionDecision" />
    <bpmn:sequenceFlow id="Flow_06" sourceRef="Event_AssignedFirst" targetRef="Gateway_MergeAssignment" />
    <bpmn:sequenceFlow id="Flow_11" sourceRef="Event_AssignedSecond" targetRef="Gateway_MergeAssignment" />
    <bpmn:sequenceFlow id="Flow_14" name="Không, chỉ định người" sourceRef="Gateway_ReceptionDecision" targetRef="Gateway_MergeAssignment" />
    <bpmn:sequenceFlow id="Flow_33" name="Có, xác nhận kèm ghi chú" sourceRef="Gateway_ReceptionDecision" targetRef="Gateway_MergeInspection">
      <bpmn:conditionExpression xsi:type="bpmn:tFormalExpression">${deskConfirmed}</bpmn:conditionExpression>
    </bpmn:sequenceFlow>
    <bpmn:sequenceFlow id="Flow_34" sourceRef="Gateway_MergeAssignment" targetRef="Task_CheckRoom" />
    <bpmn:sequenceFlow id="Flow_15" sourceRef="Task_CheckRoom" targetRef="Gateway_MergeInspection" />
    <bpmn:sequenceFlow id="Flow_InspectionMerge_To_SummarizeMerge" sourceRef="Gateway_MergeInspection" targetRef="Gateway_MergeSummarize" />
    <bpmn:sequenceFlow id="Flow_35" sourceRef="Gateway_MergeSummarize" targetRef="Task_SummarizeCharges" />
    <bpmn:sequenceFlow id="Flow_16" sourceRef="Task_SummarizeCharges" targetRef="Gateway_CheckoutScope" />
    <bpmn:sequenceFlow id="Flow_17" name="Cả booking" sourceRef="Gateway_CheckoutScope" targetRef="Task_PrintInvoiceConfirm" />
    <bpmn:sequenceFlow id="Flow_36" name="Trả riêng" sourceRef="Gateway_CheckoutScope" targetRef="Gateway_MergeScope">
      <bpmn:conditionExpression xsi:type="bpmn:tFormalExpression">${scope == 'ROOM'}</bpmn:conditionExpression>
    </bpmn:sequenceFlow>
    <bpmn:sequenceFlow id="Flow_37" sourceRef="Task_PrintInvoiceConfirm" targetRef="Gateway_Balance" />
    <bpmn:sequenceFlow id="Flow_Back_Invoice_To_SummarizeMerge" name="Quay lại" sourceRef="Event_BackFromInvoice" targetRef="Gateway_MergeSummarize" />
    <bpmn:sequenceFlow id="Flow_18" name="&gt; 0: khách trả thêm" sourceRef="Gateway_Balance" targetRef="Task_CollectPayment">
      <bpmn:conditionExpression xsi:type="bpmn:tFormalExpression">${balance &gt; 0 &amp;&amp; !directBill}</bpmn:conditionExpression>
    </bpmn:sequenceFlow>
    <bpmn:sequenceFlow id="Flow_38" name="&gt; 0: chuyển công nợ" sourceRef="Gateway_Balance" targetRef="Task_TransferToReceivable">
      <bpmn:conditionExpression xsi:type="bpmn:tFormalExpression">${balance &gt; 0 &amp;&amp; directBill}</bpmn:conditionExpression>
    </bpmn:sequenceFlow>
    <bpmn:sequenceFlow id="Flow_39" name="&lt; 0: hoàn tiền thừa" sourceRef="Gateway_Balance" targetRef="Task_RefundPayment">
      <bpmn:conditionExpression xsi:type="bpmn:tFormalExpression">${balance &lt; 0}</bpmn:conditionExpression>
    </bpmn:sequenceFlow>
    <bpmn:sequenceFlow id="Flow_20" name="= 0" sourceRef="Gateway_Balance" targetRef="Gateway_MergePayment" />
    <bpmn:sequenceFlow id="Flow_19" sourceRef="Task_CollectPayment" targetRef="Gateway_MergePayment" />
    <bpmn:sequenceFlow id="Flow_40" sourceRef="Task_TransferToReceivable" targetRef="Gateway_MergePayment" />
    <bpmn:sequenceFlow id="Flow_41" sourceRef="Task_RefundPayment" targetRef="Gateway_MergePayment" />
    <bpmn:sequenceFlow id="Flow_21" sourceRef="Gateway_MergePayment" targetRef="Task_ReturnKey" />
    <bpmn:sequenceFlow id="Flow_22" sourceRef="Task_ReturnKey" targetRef="Task_FinalizeCheckout" />
    <bpmn:sequenceFlow id="Flow_42" sourceRef="Task_FinalizeCheckout" targetRef="Task_RequestEinvoiceDraft" />
    <bpmn:sequenceFlow id="Flow_43" sourceRef="Task_RequestEinvoiceDraft" targetRef="Gateway_MergeScope" />
    <bpmn:sequenceFlow id="Flow_44" sourceRef="Gateway_MergeScope" targetRef="Task_UpdateRoomNeedCleaning" />
    <bpmn:sequenceFlow id="Flow_23" sourceRef="Task_UpdateRoomNeedCleaning" targetRef="End_Checkout" />
  </bpmn:process>
  <bpmndi:BPMNDiagram id="BPMNDiagram_Checkout">
    <bpmndi:BPMNPlane id="BPMNPlane_Checkout" bpmnElement="Collaboration_Checkout">
      <bpmndi:BPMNShape id="Participant_Checkout_di" bpmnElement="Participant_Checkout" isHorizontal="true">
        <dc:Bounds x="160" y="60" width="5070" height="1200" />
      </bpmndi:BPMNShape>
      <bpmndi:BPMNShape id="Lane_Housekeeping_di" bpmnElement="Lane_Housekeeping" isHorizontal="true">
        <dc:Bounds x="190" y="60" width="5040" height="400" />
      </bpmndi:BPMNShape>
      <bpmndi:BPMNShape id="Lane_Reception_di" bpmnElement="Lane_Reception" isHorizontal="true">
        <dc:Bounds x="190" y="460" width="5040" height="640" />
      </bpmndi:BPMNShape>
      <bpmndi:BPMNShape id="Lane_Guest_di" bpmnElement="Lane_Guest" isHorizontal="true">
        <dc:Bounds x="190" y="1100" width="5040" height="160" />
      </bpmndi:BPMNShape>
      <bpmndi:BPMNShape id="Start_CheckoutRequest_di" bpmnElement="Start_CheckoutRequest">
        <dc:Bounds x="252" y="1162" width="36" height="36" />
        <bpmndi:BPMNLabel>
          <dc:Bounds x="215" y="1203" width="110" height="28" />
        </bpmndi:BPMNLabel>
      </bpmndi:BPMNShape>
      <bpmndi:BPMNShape id="Task_GuestRequestPWA_di" bpmnElement="Task_GuestRequestPWA">
        <dc:Bounds x="535" y="1140" width="110" height="80" />
      </bpmndi:BPMNShape>
      <bpmndi:BPMNShape id="Task_ReturnKey_di" bpmnElement="Task_ReturnKey">
        <dc:Bounds x="4065" y="740" width="110" height="80" />
      </bpmndi:BPMNShape>
      <bpmndi:BPMNShape id="Gateway_CheckoutTrigger_di" bpmnElement="Gateway_CheckoutTrigger" isMarkerVisible="true">
        <dc:Bounds x="405" y="755" width="50" height="50" />
        <bpmndi:BPMNLabel>
          <dc:Bounds x="290" y="727" width="110" height="28" />
        </bpmndi:BPMNLabel>
      </bpmndi:BPMNShape>
      <bpmndi:BPMNShape id="Task_ReceptionInitiate_di" bpmnElement="Task_ReceptionInitiate">
        <dc:Bounds x="535" y="740" width="110" height="80" />
      </bpmndi:BPMNShape>
      <bpmndi:BPMNShape id="Task_ReceptionCheckOutRoom_di" bpmnElement="Task_ReceptionCheckOutRoom">
        <dc:Bounds x="535" y="620" width="110" height="80" />
      </bpmndi:BPMNShape>
      <bpmndi:BPMNShape id="Gateway_MergeTrigger_di" bpmnElement="Gateway_MergeTrigger" isMarkerVisible="true">
        <dc:Bounds x="725" y="755" width="50" height="50" />
        <bpmndi:BPMNLabel>
          <dc:Bounds x="780" y="741" width="110" height="14" />
        </bpmndi:BPMNLabel>
      </bpmndi:BPMNShape>
      <bpmndi:BPMNShape id="Gateway_InspectionRequired_di" bpmnElement="Gateway_InspectionRequired" isMarkerVisible="true">
        <dc:Bounds x="885" y="755" width="50" height="50" />
        <bpmndi:BPMNLabel>
          <dc:Bounds x="940" y="727" width="110" height="28" />
        </bpmndi:BPMNLabel>
      </bpmndi:BPMNShape>
      <bpmndi:BPMNShape id="Task_NotifyReception_di" bpmnElement="Task_NotifyReception">
        <dc:Bounds x="1975" y="620" width="110" height="80" />
      </bpmndi:BPMNShape>
      <bpmndi:BPMNShape id="Task_ReceptionAssign_di" bpmnElement="Task_ReceptionAssign">
        <dc:Bounds x="2135" y="620" width="110" height="80" />
      </bpmndi:BPMNShape>
      <bpmndi:BPMNShape id="Gateway_ReceptionDecision_di" bpmnElement="Gateway_ReceptionDecision" isMarkerVisible="true">
        <dc:Bounds x="2325" y="635" width="50" height="50" />
        <bpmndi:BPMNLabel>
          <dc:Bounds x="2380" y="607" width="110" height="28" />
        </bpmndi:BPMNLabel>
      </bpmndi:BPMNShape>
      <bpmndi:BPMNShape id="Gateway_MergeInspection_di" bpmnElement="Gateway_MergeInspection" isMarkerVisible="true">
        <dc:Bounds x="2805" y="755" width="50" height="50" />
        <bpmndi:BPMNLabel>
          <dc:Bounds x="2690" y="741" width="110" height="14" />
        </bpmndi:BPMNLabel>
      </bpmndi:BPMNShape>
      <bpmndi:BPMNShape id="Gateway_MergeSummarize_di" bpmnElement="Gateway_MergeSummarize" isMarkerVisible="true">
        <dc:Bounds x="2930" y="755" width="50" height="50" />
        <bpmndi:BPMNLabel>
          <dc:Bounds x="2900" y="722" width="110" height="28" />
        </bpmndi:BPMNLabel>
      </bpmndi:BPMNShape>
      <bpmndi:BPMNShape id="Task_SummarizeCharges_di" bpmnElement="Task_SummarizeCharges">
        <dc:Bounds x="3055" y="740" width="110" height="80" />
      </bpmndi:BPMNShape>
      <bpmndi:BPMNShape id="Gateway_CheckoutScope_di" bpmnElement="Gateway_CheckoutScope" isMarkerVisible="true">
        <dc:Bounds x="3245" y="755" width="50" height="50" />
        <bpmndi:BPMNLabel>
          <dc:Bounds x="3215" y="722" width="110" height="28" />
        </bpmndi:BPMNLabel>
      </bpmndi:BPMNShape>
      <bpmndi:BPMNShape id="Task_PrintInvoiceConfirm_di" bpmnElement="Task_PrintInvoiceConfirm">
        <dc:Bounds x="3375" y="740" width="110" height="80" />
      </bpmndi:BPMNShape>
      <bpmndi:BPMNShape id="Event_BackFromInvoice_di" bpmnElement="Event_BackFromInvoice">
        <dc:Bounds x="3457" y="802" width="36" height="36" />
        <bpmndi:BPMNLabel>
          <dc:Bounds x="3500" y="838" width="50" height="14" />
        </bpmndi:BPMNLabel>
      </bpmndi:BPMNShape>
      <bpmndi:BPMNShape id="Gateway_Balance_di" bpmnElement="Gateway_Balance" isMarkerVisible="true">
        <dc:Bounds x="3565" y="755" width="50" height="50" />
        <bpmndi:BPMNLabel>
          <dc:Bounds x="3620" y="741" width="110" height="14" />
        </bpmndi:BPMNLabel>
      </bpmndi:BPMNShape>
      <bpmndi:BPMNShape id="Task_TransferToReceivable_di" bpmnElement="Task_TransferToReceivable">
        <dc:Bounds x="3695" y="500" width="110" height="80" />
      </bpmndi:BPMNShape>
      <bpmndi:BPMNShape id="Task_CollectPayment_di" bpmnElement="Task_CollectPayment">
        <dc:Bounds x="3695" y="620" width="110" height="80" />
      </bpmndi:BPMNShape>
      <bpmndi:BPMNShape id="Task_RefundPayment_di" bpmnElement="Task_RefundPayment">
        <dc:Bounds x="3695" y="860" width="110" height="80" />
      </bpmndi:BPMNShape>
      <bpmndi:BPMNShape id="Gateway_MergePayment_di" bpmnElement="Gateway_MergePayment" isMarkerVisible="true">
        <dc:Bounds x="3885" y="755" width="50" height="50" />
        <bpmndi:BPMNLabel>
          <dc:Bounds x="3940" y="727" width="110" height="28" />
        </bpmndi:BPMNLabel>
      </bpmndi:BPMNShape>
      <bpmndi:BPMNShape id="Task_FinalizeCheckout_di" bpmnElement="Task_FinalizeCheckout">
        <dc:Bounds x="4335" y="740" width="110" height="80" />
      </bpmndi:BPMNShape>
      <bpmndi:BPMNShape id="Task_RequestEinvoiceDraft_di" bpmnElement="Task_RequestEinvoiceDraft">
        <dc:Bounds x="4495" y="740" width="110" height="80" />
      </bpmndi:BPMNShape>
      <bpmndi:BPMNShape id="Gateway_MergeScope_di" bpmnElement="Gateway_MergeScope" isMarkerVisible="true">
        <dc:Bounds x="4685" y="755" width="50" height="50" />
        <bpmndi:BPMNLabel>
          <dc:Bounds x="4655" y="722" width="110" height="28" />
        </bpmndi:BPMNLabel>
      </bpmndi:BPMNShape>
      <bpmndi:BPMNShape id="Task_UpdateRoomNeedCleaning_di" bpmnElement="Task_UpdateRoomNeedCleaning">
        <dc:Bounds x="4815" y="740" width="110" height="80" />
      </bpmndi:BPMNShape>
      <bpmndi:BPMNShape id="End_Checkout_di" bpmnElement="End_Checkout">
        <dc:Bounds x="5012" y="762" width="36" height="36" />
        <bpmndi:BPMNLabel>
          <dc:Bounds x="4975" y="803" width="110" height="14" />
        </bpmndi:BPMNLabel>
      </bpmndi:BPMNShape>
      <bpmndi:BPMNShape id="Task_BroadcastHousekeeping_di" bpmnElement="Task_BroadcastHousekeeping">
        <dc:Bounds x="1015" y="340" width="110" height="80" />
      </bpmndi:BPMNShape>
      <bpmndi:BPMNShape id="Gateway_WaitFirstAssignment_di" bpmnElement="Gateway_WaitFirstAssignment">
        <dc:Bounds x="1205" y="355" width="50" height="50" />
        <bpmndi:BPMNLabel>
          <dc:Bounds x="1175" y="410" width="110" height="28" />
        </bpmndi:BPMNLabel>
      </bpmndi:BPMNShape>
      <bpmndi:BPMNShape id="Event_AssignedFirst_di" bpmnElement="Event_AssignedFirst">
        <dc:Bounds x="1372" y="122" width="36" height="36" />
        <bpmndi:BPMNLabel>
          <dc:Bounds x="1335" y="103" width="110" height="14" />
        </bpmndi:BPMNLabel>
      </bpmndi:BPMNShape>
      <bpmndi:BPMNShape id="Event_ReminderDue_di" bpmnElement="Event_ReminderDue">
        <dc:Bounds x="1372" y="362" width="36" height="36" />
        <bpmndi:BPMNLabel>
          <dc:Bounds x="1335" y="403" width="110" height="28" />
        </bpmndi:BPMNLabel>
      </bpmndi:BPMNShape>
      <bpmndi:BPMNShape id="Task_SendReminder_di" bpmnElement="Task_SendReminder">
        <dc:Bounds x="1495" y="340" width="110" height="80" />
      </bpmndi:BPMNShape>
      <bpmndi:BPMNShape id="Gateway_WaitSecondAssignment_di" bpmnElement="Gateway_WaitSecondAssignment">
        <dc:Bounds x="1685" y="355" width="50" height="50" />
        <bpmndi:BPMNLabel>
          <dc:Bounds x="1655" y="410" width="110" height="28" />
        </bpmndi:BPMNLabel>
      </bpmndi:BPMNShape>
      <bpmndi:BPMNShape id="Event_AssignedSecond_di" bpmnElement="Event_AssignedSecond">
        <dc:Bounds x="1852" y="242" width="36" height="36" />
        <bpmndi:BPMNLabel>
          <dc:Bounds x="1815" y="223" width="110" height="14" />
        </bpmndi:BPMNLabel>
      </bpmndi:BPMNShape>
      <bpmndi:BPMNShape id="Event_EscalationDue_di" bpmnElement="Event_EscalationDue">
        <dc:Bounds x="1852" y="362" width="36" height="36" />
        <bpmndi:BPMNLabel>
          <dc:Bounds x="1815" y="403" width="110" height="42" />
        </bpmndi:BPMNLabel>
      </bpmndi:BPMNShape>
      <bpmndi:BPMNShape id="Gateway_MergeAssignment_di" bpmnElement="Gateway_MergeAssignment" isMarkerVisible="true">
        <dc:Bounds x="2485" y="235" width="50" height="50" />
        <bpmndi:BPMNLabel>
          <dc:Bounds x="2370" y="207" width="110" height="28" />
        </bpmndi:BPMNLabel>
      </bpmndi:BPMNShape>
      <bpmndi:BPMNShape id="Task_CheckRoom_di" bpmnElement="Task_CheckRoom">
        <dc:Bounds x="2615" y="220" width="110" height="80" />
      </bpmndi:BPMNShape>
      <bpmndi:BPMNEdge id="Flow_24_di" bpmnElement="Flow_24">
        <di:waypoint x="288" y="1180" />
        <di:waypoint x="380" y="1180" />
        <di:waypoint x="380" y="780" />
        <di:waypoint x="405" y="780" />
      </bpmndi:BPMNEdge>
      <bpmndi:BPMNEdge id="Flow_01_di" bpmnElement="Flow_01">
        <di:waypoint x="430" y="805" />
        <di:waypoint x="430" y="1180" />
        <di:waypoint x="535" y="1180" />
        <bpmndi:BPMNLabel>
          <dc:Bounds x="436" y="1163" width="90" height="28" />
        </bpmndi:BPMNLabel>
      </bpmndi:BPMNEdge>
      <bpmndi:BPMNEdge id="Flow_25_di" bpmnElement="Flow_25">
        <di:waypoint x="455" y="780" />
        <di:waypoint x="535" y="780" />
        <bpmndi:BPMNLabel>
          <dc:Bounds x="459" y="763" width="46" height="14" />
        </bpmndi:BPMNLabel>
      </bpmndi:BPMNEdge>
      <bpmndi:BPMNEdge id="Flow_26_di" bpmnElement="Flow_26">
        <di:waypoint x="430" y="755" />
        <di:waypoint x="430" y="660" />
        <di:waypoint x="535" y="660" />
        <bpmndi:BPMNLabel>
          <dc:Bounds x="436" y="629" width="90" height="28" />
        </bpmndi:BPMNLabel>
      </bpmndi:BPMNEdge>
      <bpmndi:BPMNEdge id="Flow_27_di" bpmnElement="Flow_27">
        <di:waypoint x="645" y="1180" />
        <di:waypoint x="750" y="1180" />
        <di:waypoint x="750" y="805" />
      </bpmndi:BPMNEdge>
      <bpmndi:BPMNEdge id="Flow_28_di" bpmnElement="Flow_28">
        <di:waypoint x="645" y="780" />
        <di:waypoint x="725" y="780" />
      </bpmndi:BPMNEdge>
      <bpmndi:BPMNEdge id="Flow_29_di" bpmnElement="Flow_29">
        <di:waypoint x="645" y="660" />
        <di:waypoint x="750" y="660" />
        <di:waypoint x="750" y="755" />
      </bpmndi:BPMNEdge>
      <bpmndi:BPMNEdge id="Flow_30_di" bpmnElement="Flow_30">
        <di:waypoint x="775" y="780" />
        <di:waypoint x="885" y="780" />
      </bpmndi:BPMNEdge>
      <bpmndi:BPMNEdge id="Flow_02_di" bpmnElement="Flow_02">
        <di:waypoint x="910" y="755" />
        <di:waypoint x="910" y="380" />
        <di:waypoint x="1015" y="380" />
        <bpmndi:BPMNLabel>
          <dc:Bounds x="916" y="363" width="22" height="14" />
        </bpmndi:BPMNLabel>
      </bpmndi:BPMNEdge>
      <bpmndi:BPMNEdge id="Flow_31_di" bpmnElement="Flow_31">
        <di:waypoint x="910" y="805" />
        <di:waypoint x="910" y="900" />
        <di:waypoint x="2830" y="900" />
        <di:waypoint x="2830" y="805" />
        <bpmndi:BPMNLabel>
          <dc:Bounds x="916" y="883" width="40" height="14" />
        </bpmndi:BPMNLabel>
      </bpmndi:BPMNEdge>
      <bpmndi:BPMNEdge id="Flow_03_di" bpmnElement="Flow_03">
        <di:waypoint x="1125" y="380" />
        <di:waypoint x="1205" y="380" />
      </bpmndi:BPMNEdge>
      <bpmndi:BPMNEdge id="Flow_04_di" bpmnElement="Flow_04">
        <di:waypoint x="1230" y="355" />
        <di:waypoint x="1230" y="140" />
        <di:waypoint x="1372" y="140" />
      </bpmndi:BPMNEdge>
      <bpmndi:BPMNEdge id="Flow_05_di" bpmnElement="Flow_05">
        <di:waypoint x="1255" y="380" />
        <di:waypoint x="1372" y="380" />
      </bpmndi:BPMNEdge>
      <bpmndi:BPMNEdge id="Flow_07_di" bpmnElement="Flow_07">
        <di:waypoint x="1408" y="380" />
        <di:waypoint x="1495" y="380" />
      </bpmndi:BPMNEdge>
      <bpmndi:BPMNEdge id="Flow_08_di" bpmnElement="Flow_08">
        <di:waypoint x="1605" y="380" />
        <di:waypoint x="1685" y="380" />
      </bpmndi:BPMNEdge>
      <bpmndi:BPMNEdge id="Flow_09_di" bpmnElement="Flow_09">
        <di:waypoint x="1710" y="355" />
        <di:waypoint x="1710" y="260" />
        <di:waypoint x="1852" y="260" />
      </bpmndi:BPMNEdge>
      <bpmndi:BPMNEdge id="Flow_10_di" bpmnElement="Flow_10">
        <di:waypoint x="1735" y="380" />
        <di:waypoint x="1852" y="380" />
      </bpmndi:BPMNEdge>
      <bpmndi:BPMNEdge id="Flow_12_di" bpmnElement="Flow_12">
        <di:waypoint x="1888" y="380" />
        <di:waypoint x="1950" y="380" />
        <di:waypoint x="1950" y="660" />
        <di:waypoint x="1975" y="660" />
      </bpmndi:BPMNEdge>
      <bpmndi:BPMNEdge id="Flow_13_di" bpmnElement="Flow_13">
        <di:waypoint x="2085" y="660" />
        <di:waypoint x="2135" y="660" />
      </bpmndi:BPMNEdge>
      <bpmndi:BPMNEdge id="Flow_32_di" bpmnElement="Flow_32">
        <di:waypoint x="2245" y="660" />
        <di:waypoint x="2325" y="660" />
      </bpmndi:BPMNEdge>
      <bpmndi:BPMNEdge id="Flow_06_di" bpmnElement="Flow_06">
        <di:waypoint x="1408" y="140" />
        <di:waypoint x="2510" y="140" />
        <di:waypoint x="2510" y="235" />
      </bpmndi:BPMNEdge>
      <bpmndi:BPMNEdge id="Flow_11_di" bpmnElement="Flow_11">
        <di:waypoint x="1888" y="260" />
        <di:waypoint x="2485" y="260" />
      </bpmndi:BPMNEdge>
      <bpmndi:BPMNEdge id="Flow_14_di" bpmnElement="Flow_14">
        <di:waypoint x="2350" y="635" />
        <di:waypoint x="2350" y="380" />
        <di:waypoint x="2510" y="380" />
        <di:waypoint x="2510" y="285" />
        <bpmndi:BPMNLabel>
          <dc:Bounds x="2254" y="388" width="90" height="28" />
        </bpmndi:BPMNLabel>
      </bpmndi:BPMNEdge>
      <bpmndi:BPMNEdge id="Flow_33_di" bpmnElement="Flow_33">
        <di:waypoint x="2350" y="685" />
        <di:waypoint x="2350" y="780" />
        <di:waypoint x="2805" y="780" />
        <bpmndi:BPMNLabel>
          <dc:Bounds x="2356" y="763" width="90" height="28" />
        </bpmndi:BPMNLabel>
      </bpmndi:BPMNEdge>
      <bpmndi:BPMNEdge id="Flow_34_di" bpmnElement="Flow_34">
        <di:waypoint x="2535" y="260" />
        <di:waypoint x="2615" y="260" />
      </bpmndi:BPMNEdge>
      <bpmndi:BPMNEdge id="Flow_15_di" bpmnElement="Flow_15">
        <di:waypoint x="2725" y="260" />
        <di:waypoint x="2830" y="260" />
        <di:waypoint x="2830" y="755" />
      </bpmndi:BPMNEdge>
      <bpmndi:BPMNEdge id="Flow_InspectionMerge_To_SummarizeMerge_di" bpmnElement="Flow_InspectionMerge_To_SummarizeMerge">
        <di:waypoint x="2855" y="780" />
        <di:waypoint x="2930" y="780" />
      </bpmndi:BPMNEdge>
      <bpmndi:BPMNEdge id="Flow_35_di" bpmnElement="Flow_35">
        <di:waypoint x="2980" y="780" />
        <di:waypoint x="3055" y="780" />
      </bpmndi:BPMNEdge>
      <bpmndi:BPMNEdge id="Flow_Back_Invoice_To_SummarizeMerge_di" bpmnElement="Flow_Back_Invoice_To_SummarizeMerge">
        <di:waypoint x="3475" y="838" />
        <di:waypoint x="3475" y="880" />
        <di:waypoint x="2955" y="880" />
        <di:waypoint x="2955" y="805" />
        <bpmndi:BPMNLabel>
          <dc:Bounds x="3200" y="883" width="50" height="14" />
        </bpmndi:BPMNLabel>
      </bpmndi:BPMNEdge>
      <bpmndi:BPMNEdge id="Flow_16_di" bpmnElement="Flow_16">
        <di:waypoint x="3165" y="780" />
        <di:waypoint x="3245" y="780" />
      </bpmndi:BPMNEdge>
      <bpmndi:BPMNEdge id="Flow_17_di" bpmnElement="Flow_17">
        <di:waypoint x="3295" y="780" />
        <di:waypoint x="3375" y="780" />
        <bpmndi:BPMNLabel>
          <dc:Bounds x="3299" y="763" width="70" height="14" />
        </bpmndi:BPMNLabel>
      </bpmndi:BPMNEdge>
      <bpmndi:BPMNEdge id="Flow_36_di" bpmnElement="Flow_36">
        <di:waypoint x="3270" y="805" />
        <di:waypoint x="3270" y="1020" />
        <di:waypoint x="4710" y="1020" />
        <di:waypoint x="4710" y="805" />
        <bpmndi:BPMNLabel>
          <dc:Bounds x="3276" y="1003" width="64" height="14" />
        </bpmndi:BPMNLabel>
      </bpmndi:BPMNEdge>
      <bpmndi:BPMNEdge id="Flow_37_di" bpmnElement="Flow_37">
        <di:waypoint x="3485" y="780" />
        <di:waypoint x="3565" y="780" />
      </bpmndi:BPMNEdge>
      <bpmndi:BPMNEdge id="Flow_18_di" bpmnElement="Flow_18">
        <di:waypoint x="3590" y="755" />
        <di:waypoint x="3590" y="660" />
        <di:waypoint x="3695" y="660" />
        <bpmndi:BPMNLabel>
          <dc:Bounds x="3596" y="643" width="90" height="28" />
        </bpmndi:BPMNLabel>
      </bpmndi:BPMNEdge>
      <bpmndi:BPMNEdge id="Flow_38_di" bpmnElement="Flow_38">
        <di:waypoint x="3590" y="755" />
        <di:waypoint x="3590" y="540" />
        <di:waypoint x="3695" y="540" />
        <bpmndi:BPMNLabel>
          <dc:Bounds x="3596" y="523" width="90" height="28" />
        </bpmndi:BPMNLabel>
      </bpmndi:BPMNEdge>
      <bpmndi:BPMNEdge id="Flow_39_di" bpmnElement="Flow_39">
        <di:waypoint x="3590" y="805" />
        <di:waypoint x="3590" y="900" />
        <di:waypoint x="3695" y="900" />
        <bpmndi:BPMNLabel>
          <dc:Bounds x="3596" y="883" width="90" height="28" />
        </bpmndi:BPMNLabel>
      </bpmndi:BPMNEdge>
      <bpmndi:BPMNEdge id="Flow_20_di" bpmnElement="Flow_20">
        <di:waypoint x="3615" y="780" />
        <di:waypoint x="3885" y="780" />
        <bpmndi:BPMNLabel>
          <dc:Bounds x="3619" y="763" width="28" height="14" />
        </bpmndi:BPMNLabel>
      </bpmndi:BPMNEdge>
      <bpmndi:BPMNEdge id="Flow_19_di" bpmnElement="Flow_19">
        <di:waypoint x="3805" y="660" />
        <di:waypoint x="3910" y="660" />
        <di:waypoint x="3910" y="755" />
      </bpmndi:BPMNEdge>
      <bpmndi:BPMNEdge id="Flow_40_di" bpmnElement="Flow_40">
        <di:waypoint x="3805" y="540" />
        <di:waypoint x="3910" y="540" />
        <di:waypoint x="3910" y="755" />
      </bpmndi:BPMNEdge>
      <bpmndi:BPMNEdge id="Flow_41_di" bpmnElement="Flow_41">
        <di:waypoint x="3805" y="900" />
        <di:waypoint x="3910" y="900" />
        <di:waypoint x="3910" y="805" />
      </bpmndi:BPMNEdge>
      <bpmndi:BPMNEdge id="Flow_21_di" bpmnElement="Flow_21">
        <di:waypoint x="3935" y="780" />
        <di:waypoint x="4065" y="780" />
      </bpmndi:BPMNEdge>
      <bpmndi:BPMNEdge id="Flow_22_di" bpmnElement="Flow_22">
        <di:waypoint x="4175" y="780" />
        <di:waypoint x="4335" y="780" />
      </bpmndi:BPMNEdge>
      <bpmndi:BPMNEdge id="Flow_42_di" bpmnElement="Flow_42">
        <di:waypoint x="4445" y="780" />
        <di:waypoint x="4495" y="780" />
      </bpmndi:BPMNEdge>
      <bpmndi:BPMNEdge id="Flow_43_di" bpmnElement="Flow_43">
        <di:waypoint x="4605" y="780" />
        <di:waypoint x="4685" y="780" />
      </bpmndi:BPMNEdge>
      <bpmndi:BPMNEdge id="Flow_44_di" bpmnElement="Flow_44">
        <di:waypoint x="4735" y="780" />
        <di:waypoint x="4815" y="780" />
      </bpmndi:BPMNEdge>
      <bpmndi:BPMNEdge id="Flow_23_di" bpmnElement="Flow_23">
        <di:waypoint x="4925" y="780" />
        <di:waypoint x="5012" y="780" />
      </bpmndi:BPMNEdge>
    </bpmndi:BPMNPlane>
  </bpmndi:BPMNDiagram>
</bpmn:definitions>$bpmn$,
 'Trả phòng',
 'Khách hoặc lễ tân yêu cầu trả phòng, buồng phòng kiểm tra phòng (nhắc nhở và leo thang lễ tân theo SLA), lễ tân tổng hợp phí, thanh toán, nhận chìa khóa và hoàn tất; mỗi phòng một case, mỗi bước của lễ tân có thể quay lại bước trước.',
 true, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP)
ON CONFLICT (id, version) DO NOTHING;

-- 0.1.32 (guest service request process version 2) Guest service request process version 2: the model the guest's request form reports steps against.
-- It is version 1 with every element id kept, and the changes the real screens need. The case opens when the request form is
-- shown, so "Khách bắt đầu nhập yêu cầu" starts then and completes at the guest's first category pick or keystroke, which starts
-- "Nhập nội dung yêu cầu dịch vụ". "Quay lại" (an interrupting boundary event on the typing task, merged back by "Vào bước nhập yêu cầu")
-- sends the token back to the beginning when the guest leaves the form after typing. The guest's last step is receiving the
-- notice that the service is done (the rating no screen asks for is gone). Version 1 stays for the cases it already
-- holds; a model is never edited, a change is a new version. Version 2 becomes the active one (one active version per process).
UPDATE bpmn_processes
SET is_active = false, updated_at = CURRENT_TIMESTAMP
WHERE id = 'Process_GuestServiceRequest' AND version = 1 AND is_active;

INSERT INTO bpmn_processes (id, version, bpmn_file, name, description, is_active, created_at, updated_at) VALUES
('Process_GuestServiceRequest', 2, $bpmn$<?xml version="1.0" encoding="UTF-8"?>
<bpmn:definitions xmlns:bpmn="http://www.omg.org/spec/BPMN/20100524/MODEL" xmlns:bpmndi="http://www.omg.org/spec/BPMN/20100524/DI" xmlns:dc="http://www.omg.org/spec/DD/20100524/DC" xmlns:di="http://www.omg.org/spec/DD/20100524/DI" id="Definitions_1" targetNamespace="http://bpmn.io/schema/bpmn">
  <bpmn:collaboration id="Collaboration_0">
    <bpmn:participant id="Participant_GuestServiceRequest" name="Quy trình tiếp nhận và xử lý yêu cầu dịch vụ buồng phòng" processRef="Process_GuestServiceRequest" />
  </bpmn:collaboration>
  <bpmn:process id="Process_GuestServiceRequest" isExecutable="true">
    <bpmn:laneSet id="LaneSet_1">
      <bpmn:lane id="Lane_Guest" name="Khách hàng">
        <bpmn:flowNodeRef>Gateway_RequestEntry</bpmn:flowNodeRef>
        <bpmn:flowNodeRef>Event_BackFromTypeText</bpmn:flowNodeRef>
        <bpmn:flowNodeRef>Gateway_MergeRequestInput</bpmn:flowNodeRef>
        <bpmn:flowNodeRef>Task_RecordVoiceRequest</bpmn:flowNodeRef>
        <bpmn:flowNodeRef>Gateway_InputMethod</bpmn:flowNodeRef>
        <bpmn:flowNodeRef>Task_BeginRequest</bpmn:flowNodeRef>
        <bpmn:flowNodeRef>StartEvent_ServiceNeeded</bpmn:flowNodeRef>
        <bpmn:flowNodeRef>Task_NotifyGuestCompletion</bpmn:flowNodeRef>
        <bpmn:flowNodeRef>EndEvent_RequestCompleted</bpmn:flowNodeRef>
        <bpmn:flowNodeRef>Task_TypeTextRequest</bpmn:flowNodeRef>
      </bpmn:lane>
      <bpmn:lane id="Lane_Reception" name="Lễ tân">
        <bpmn:flowNodeRef>Task_ReceptionAssignStaff</bpmn:flowNodeRef>
      </bpmn:lane>
      <bpmn:lane id="Lane_Housekeeping" name="Nhân viên buồng phòng">
        <bpmn:flowNodeRef>Task_LocateRoomAndFilterStaff</bpmn:flowNodeRef>
        <bpmn:flowNodeRef>Task_BroadcastRequest</bpmn:flowNodeRef>
        <bpmn:flowNodeRef>Gateway_AwaitFirstClaim</bpmn:flowNodeRef>
        <bpmn:flowNodeRef>Timer_ReminderDue</bpmn:flowNodeRef>
        <bpmn:flowNodeRef>Task_SendReminder</bpmn:flowNodeRef>
        <bpmn:flowNodeRef>Task_PerformService</bpmn:flowNodeRef>
        <bpmn:flowNodeRef>Timer_EscalationDue</bpmn:flowNodeRef>
        <bpmn:flowNodeRef>Gateway_AwaitSecondClaim</bpmn:flowNodeRef>
        <bpmn:flowNodeRef>Event_TaskClaimed</bpmn:flowNodeRef>
      </bpmn:lane>
    </bpmn:laneSet>
    <bpmn:sequenceFlow id="Flow_1" sourceRef="StartEvent_ServiceNeeded" targetRef="Gateway_RequestEntry" />
    <bpmn:sequenceFlow id="Flow_RequestEntry_To_Begin" sourceRef="Gateway_RequestEntry" targetRef="Task_BeginRequest" />
    <bpmn:sequenceFlow id="Flow_Back_TypeText_To_RequestEntry" sourceRef="Event_BackFromTypeText" targetRef="Gateway_RequestEntry" />
    <bpmn:sequenceFlow id="Flow_2" sourceRef="Task_BeginRequest" targetRef="Gateway_InputMethod" />
    <bpmn:sequenceFlow id="Flow_3" name="Có (ghi âm)" sourceRef="Gateway_InputMethod" targetRef="Task_RecordVoiceRequest" />
    <bpmn:sequenceFlow id="Flow_4" name="Không (nhập văn bản)" sourceRef="Gateway_InputMethod" targetRef="Task_TypeTextRequest" />
    <bpmn:sequenceFlow id="Flow_5" sourceRef="Task_RecordVoiceRequest" targetRef="Gateway_MergeRequestInput" />
    <bpmn:sequenceFlow id="Flow_6" sourceRef="Task_TypeTextRequest" targetRef="Gateway_MergeRequestInput" />
    <bpmn:sequenceFlow id="Flow_7" sourceRef="Gateway_MergeRequestInput" targetRef="Task_LocateRoomAndFilterStaff" />
    <bpmn:sequenceFlow id="Flow_8" sourceRef="Task_LocateRoomAndFilterStaff" targetRef="Task_BroadcastRequest" />
    <bpmn:sequenceFlow id="Flow_9" sourceRef="Task_BroadcastRequest" targetRef="Gateway_AwaitFirstClaim" />
    <bpmn:sequenceFlow id="Flow_10" sourceRef="Gateway_AwaitFirstClaim" targetRef="Event_TaskClaimed" />
    <bpmn:sequenceFlow id="Flow_11" sourceRef="Gateway_AwaitFirstClaim" targetRef="Timer_ReminderDue" />
    <bpmn:sequenceFlow id="Flow_12" sourceRef="Event_TaskClaimed" targetRef="Task_PerformService" />
    <bpmn:sequenceFlow id="Flow_13" sourceRef="Timer_ReminderDue" targetRef="Task_SendReminder" />
    <bpmn:sequenceFlow id="Flow_14" sourceRef="Task_SendReminder" targetRef="Gateway_AwaitSecondClaim" />
    <bpmn:sequenceFlow id="Flow_15" name="Có người nhận việc" sourceRef="Gateway_AwaitSecondClaim" targetRef="Event_TaskClaimed" />
    <bpmn:sequenceFlow id="Flow_16" name="Chờ thêm 5 phút" sourceRef="Gateway_AwaitSecondClaim" targetRef="Timer_EscalationDue" />
    <bpmn:sequenceFlow id="Flow_18" sourceRef="Timer_EscalationDue" targetRef="Task_ReceptionAssignStaff" />
    <bpmn:sequenceFlow id="Flow_23" sourceRef="Task_PerformService" targetRef="Task_NotifyGuestCompletion" />
    <bpmn:sequenceFlow id="Flow_24" sourceRef="Task_NotifyGuestCompletion" targetRef="EndEvent_RequestCompleted" />
    <bpmn:exclusiveGateway id="Gateway_RequestEntry" name="Vào bước nhập yêu cầu" />
    <bpmn:exclusiveGateway id="Gateway_MergeRequestInput" name="Hợp luồng tiếp nhận" />
    <bpmn:userTask id="Task_RecordVoiceRequest" name="Nhấn giữ nút ghi âm và nói nội dung yêu cầu" />
    <bpmn:exclusiveGateway id="Gateway_InputMethod" name="Khách chọn gửi bằng giọng nói?" />
    <bpmn:userTask id="Task_BeginRequest" name="Khách bắt đầu nhập yêu cầu dịch vụ" />
    <bpmn:startEvent id="StartEvent_ServiceNeeded" name="Phát sinh nhu cầu dọn phòng hoặc dịch vụ" />
    <bpmn:serviceTask id="Task_LocateRoomAndFilterStaff" name="Hệ thống xác định phòng và lọc nhân viên phù hợp" />
    <bpmn:serviceTask id="Task_BroadcastRequest" name="Phân phối thông minh: chờ nhân viên nhận việc" />
    <bpmn:eventBasedGateway id="Gateway_AwaitFirstClaim" name="Chờ phản hồi trong 5 phút" />
    <bpmn:intermediateCatchEvent id="Timer_ReminderDue" name="Hết 5 phút">
      <bpmn:timerEventDefinition>
        <bpmn:timeDuration>PT5M</bpmn:timeDuration>
      </bpmn:timerEventDefinition>
    </bpmn:intermediateCatchEvent>
    <bpmn:serviceTask id="Task_SendReminder" name="Gửi thông báo nhắc nhở nhóm buồng phòng" />
    <bpmn:userTask id="Task_PerformService" name="Nhân viên đến phòng dọn dẹp hoặc cấp đồ">
      <bpmn:incoming>Flow_12</bpmn:incoming>
      <bpmn:incoming>Flow_17</bpmn:incoming>
    </bpmn:userTask>
    <bpmn:intermediateCatchEvent id="Timer_EscalationDue" name="Thêm 5 phút vẫn chưa có người nhận">
      <bpmn:timerEventDefinition>
        <bpmn:timeDuration>PT5M</bpmn:timeDuration>
      </bpmn:timerEventDefinition>
    </bpmn:intermediateCatchEvent>
    <bpmn:userTask id="Task_ReceptionAssignStaff" name="Lễ tân nhận cảnh báo: chỉ định nhân viên cụ thể">
      <bpmn:outgoing>Flow_17</bpmn:outgoing>
    </bpmn:userTask>
    <bpmn:eventBasedGateway id="Gateway_AwaitSecondClaim" />
    <bpmn:intermediateCatchEvent id="Event_TaskClaimed" name="Có nhân viên nhận việc">
      <bpmn:incoming>Flow_15</bpmn:incoming>
      <bpmn:messageEventDefinition />
    </bpmn:intermediateCatchEvent>
    <bpmn:userTask id="Task_NotifyGuestCompletion" name="Khách nhận thông báo dịch vụ hoàn tất" />
    <bpmn:endEvent id="EndEvent_RequestCompleted" name="Yêu cầu hoàn tất thành công" />
    <bpmn:userTask id="Task_TypeTextRequest" name="Nhập nội dung yêu cầu dịch vụ vào ô văn bản" />
    <bpmn:boundaryEvent id="Event_BackFromTypeText" name="Quay lại" attachedToRef="Task_TypeTextRequest" cancelActivity="true">
      <bpmn:outgoing>Flow_Back_TypeText_To_RequestEntry</bpmn:outgoing>
    </bpmn:boundaryEvent>
    <bpmn:sequenceFlow id="Flow_17" sourceRef="Task_ReceptionAssignStaff" targetRef="Task_PerformService" />
  </bpmn:process>
  <bpmndi:BPMNDiagram id="BPMNDiagram_1">
    <bpmndi:BPMNPlane id="BPMNPlane_1" bpmnElement="Collaboration_0">
      <bpmndi:BPMNShape id="Participant_GuestServiceRequest_di" bpmnElement="Participant_GuestServiceRequest" isHorizontal="true">
        <dc:Bounds x="120" y="80" width="1870" height="840" />
      </bpmndi:BPMNShape>
      <bpmndi:BPMNShape id="Lane_Housekeeping_di" bpmnElement="Lane_Housekeeping" isHorizontal="true">
        <dc:Bounds x="150" y="620" width="1840" height="300" />
      </bpmndi:BPMNShape>
      <bpmndi:BPMNShape id="Lane_Reception_di" bpmnElement="Lane_Reception" isHorizontal="true">
        <dc:Bounds x="150" y="380" width="1840" height="240" />
      </bpmndi:BPMNShape>
      <bpmndi:BPMNShape id="Lane_Guest_di" bpmnElement="Lane_Guest" isHorizontal="true">
        <dc:Bounds x="150" y="80" width="1840" height="300" />
      </bpmndi:BPMNShape>
      <bpmndi:BPMNShape id="Gateway_MergeRequestInput_di" bpmnElement="Gateway_MergeRequestInput" isMarkerVisible="true">
        <dc:Bounds x="745" y="183" width="50" height="50" />
        <bpmndi:BPMNLabel>
          <dc:Bounds x="828" y="194" width="124" height="27" />
        </bpmndi:BPMNLabel>
      </bpmndi:BPMNShape>
      <bpmndi:BPMNShape id="Task_RecordVoiceRequest_di" bpmnElement="Task_RecordVoiceRequest">
        <dc:Bounds x="600" y="100" width="100" height="80" />
      </bpmndi:BPMNShape>
      <bpmndi:BPMNShape id="Gateway_InputMethod_di" bpmnElement="Gateway_InputMethod" isMarkerVisible="true">
        <dc:Bounds x="495" y="183" width="50" height="50" />
        <bpmndi:BPMNLabel>
          <dc:Bounds x="555" y="194" width="78" height="27" />
        </bpmndi:BPMNLabel>
      </bpmndi:BPMNShape>
      <bpmndi:BPMNShape id="Task_BeginRequest_di" bpmnElement="Task_BeginRequest">
        <dc:Bounds x="350" y="168" width="100" height="80" />
      </bpmndi:BPMNShape>
      <bpmndi:BPMNShape id="StartEvent_ServiceNeeded_di" bpmnElement="StartEvent_ServiceNeeded">
        <dc:Bounds x="200" y="190" width="36" height="36" />
      </bpmndi:BPMNShape>
      <bpmndi:BPMNShape id="Task_LocateRoomAndFilterStaff_di" bpmnElement="Task_LocateRoomAndFilterStaff">
        <dc:Bounds x="770" y="700" width="100" height="80" />
      </bpmndi:BPMNShape>
      <bpmndi:BPMNShape id="Task_BroadcastRequest_di" bpmnElement="Task_BroadcastRequest">
        <dc:Bounds x="895" y="700" width="100" height="80" />
      </bpmndi:BPMNShape>
      <bpmndi:BPMNShape id="Gateway_AwaitFirstClaim_di" bpmnElement="Gateway_AwaitFirstClaim" isMarkerVisible="true">
        <dc:Bounds x="1025" y="715" width="50" height="50" />
        <bpmndi:BPMNLabel>
          <dc:Bounds x="1066" y="746.5" width="68" height="27" />
        </bpmndi:BPMNLabel>
      </bpmndi:BPMNShape>
      <bpmndi:BPMNShape id="Timer_ReminderDue_di" bpmnElement="Timer_ReminderDue">
        <dc:Bounds x="1132" y="662" width="36" height="36" />
        <bpmndi:BPMNLabel>
          <dc:Bounds x="1124" y="638" width="52" height="14" />
        </bpmndi:BPMNLabel>
      </bpmndi:BPMNShape>
      <bpmndi:BPMNShape id="Task_SendReminder_di" bpmnElement="Task_SendReminder">
        <dc:Bounds x="1215" y="645" width="110" height="70" />
      </bpmndi:BPMNShape>
      <bpmndi:BPMNShape id="Task_PerformService_di" bpmnElement="Task_PerformService">
        <dc:Bounds x="1750" y="780" width="100" height="80" />
      </bpmndi:BPMNShape>
      <bpmndi:BPMNShape id="Timer_EscalationDue_di" bpmnElement="Timer_EscalationDue">
        <dc:Bounds x="1472" y="662" width="36" height="36" />
        <bpmndi:BPMNLabel>
          <dc:Bounds x="1449" y="698" width="82" height="27" />
        </bpmndi:BPMNLabel>
      </bpmndi:BPMNShape>
      <bpmndi:BPMNShape id="Task_ReceptionAssignStaff_di" bpmnElement="Task_ReceptionAssignStaff">
        <dc:Bounds x="1430" y="450" width="120" height="80" />
      </bpmndi:BPMNShape>
      <bpmndi:BPMNShape id="Gateway_AwaitSecondClaim_di" bpmnElement="Gateway_AwaitSecondClaim" isMarkerVisible="true">
        <dc:Bounds x="1385" y="655" width="50" height="50" />
        <bpmndi:BPMNLabel>
          <dc:Bounds x="1298" y="570" width="84" height="40" />
        </bpmndi:BPMNLabel>
      </bpmndi:BPMNShape>
      <bpmndi:BPMNShape id="Event_TaskClaimed_di" bpmnElement="Event_TaskClaimed">
        <dc:Bounds x="1392" y="802" width="36" height="36" />
        <bpmndi:BPMNLabel>
          <dc:Bounds x="1377" y="848" width="65" height="27" />
        </bpmndi:BPMNLabel>
      </bpmndi:BPMNShape>
      <bpmndi:BPMNShape id="Task_NotifyGuestCompletion_di" bpmnElement="Task_NotifyGuestCompletion">
        <dc:Bounds x="1750" y="190" width="100" height="80" />
      </bpmndi:BPMNShape>
      <bpmndi:BPMNShape id="EndEvent_RequestCompleted_di" bpmnElement="EndEvent_RequestCompleted">
        <dc:Bounds x="1912" y="212" width="36" height="36" />
        <bpmndi:BPMNLabel>
          <dc:Bounds x="1888" y="248" width="84" height="27" />
        </bpmndi:BPMNLabel>
      </bpmndi:BPMNShape>
      <bpmndi:BPMNShape id="Task_TypeTextRequest_di" bpmnElement="Task_TypeTextRequest">
        <dc:Bounds x="600" y="250" width="100" height="80" />
      </bpmndi:BPMNShape>
      <bpmndi:BPMNShape id="Gateway_RequestEntry_di" bpmnElement="Gateway_RequestEntry" isMarkerVisible="true">
        <dc:Bounds x="260" y="183" width="50" height="50" />
        <bpmndi:BPMNLabel>
          <dc:Bounds x="236" y="143" width="98" height="27" />
        </bpmndi:BPMNLabel>
      </bpmndi:BPMNShape>
      <bpmndi:BPMNShape id="Event_BackFromTypeText_di" bpmnElement="Event_BackFromTypeText">
        <dc:Bounds x="632" y="312" width="36" height="36" />
        <bpmndi:BPMNLabel>
          <dc:Bounds x="670" y="334" width="54" height="14" />
        </bpmndi:BPMNLabel>
      </bpmndi:BPMNShape>
      <bpmndi:BPMNEdge id="Flow_1_di" bpmnElement="Flow_1">
        <di:waypoint x="236" y="208" />
        <di:waypoint x="260" y="208" />
      </bpmndi:BPMNEdge>
      <bpmndi:BPMNEdge id="Flow_RequestEntry_To_Begin_di" bpmnElement="Flow_RequestEntry_To_Begin">
        <di:waypoint x="310" y="208" />
        <di:waypoint x="350" y="208" />
      </bpmndi:BPMNEdge>
      <bpmndi:BPMNEdge id="Flow_Back_TypeText_To_RequestEntry_di" bpmnElement="Flow_Back_TypeText_To_RequestEntry">
        <di:waypoint x="650" y="348" />
        <di:waypoint x="650" y="362" />
        <di:waypoint x="285" y="362" />
        <di:waypoint x="285" y="233" />
      </bpmndi:BPMNEdge>
      <bpmndi:BPMNEdge id="Flow_2_di" bpmnElement="Flow_2">
        <di:waypoint x="450" y="208" />
        <di:waypoint x="495" y="208" />
      </bpmndi:BPMNEdge>
      <bpmndi:BPMNEdge id="Flow_3_di" bpmnElement="Flow_3">
        <di:waypoint x="520" y="183" />
        <di:waypoint x="520" y="140" />
        <di:waypoint x="600" y="140" />
      </bpmndi:BPMNEdge>
      <bpmndi:BPMNEdge id="Flow_4_di" bpmnElement="Flow_4">
        <di:waypoint x="520" y="233" />
        <di:waypoint x="520" y="290" />
        <di:waypoint x="600" y="290" />
        <bpmndi:BPMNLabel>
          <dc:Bounds x="495" y="253" width="80" height="14" />
        </bpmndi:BPMNLabel>
      </bpmndi:BPMNEdge>
      <bpmndi:BPMNEdge id="Flow_5_di" bpmnElement="Flow_5">
        <di:waypoint x="700" y="140" />
        <di:waypoint x="770" y="140" />
        <di:waypoint x="770" y="183" />
      </bpmndi:BPMNEdge>
      <bpmndi:BPMNEdge id="Flow_6_di" bpmnElement="Flow_6">
        <di:waypoint x="700" y="290" />
        <di:waypoint x="770" y="290" />
        <di:waypoint x="770" y="233" />
      </bpmndi:BPMNEdge>
      <bpmndi:BPMNEdge id="Flow_7_di" bpmnElement="Flow_7">
        <di:waypoint x="795" y="208" />
        <di:waypoint x="820" y="208" />
        <di:waypoint x="820" y="700" />
      </bpmndi:BPMNEdge>
      <bpmndi:BPMNEdge id="Flow_8_di" bpmnElement="Flow_8">
        <di:waypoint x="870" y="740" />
        <di:waypoint x="895" y="740" />
      </bpmndi:BPMNEdge>
      <bpmndi:BPMNEdge id="Flow_9_di" bpmnElement="Flow_9">
        <di:waypoint x="995" y="740" />
        <di:waypoint x="1025" y="740" />
      </bpmndi:BPMNEdge>
      <bpmndi:BPMNEdge id="Flow_10_di" bpmnElement="Flow_10">
        <di:waypoint x="1050" y="765" />
        <di:waypoint x="1050" y="820" />
        <di:waypoint x="1392" y="820" />
      </bpmndi:BPMNEdge>
      <bpmndi:BPMNEdge id="Flow_11_di" bpmnElement="Flow_11">
        <di:waypoint x="1050" y="715" />
        <di:waypoint x="1050" y="680" />
        <di:waypoint x="1132" y="680" />
      </bpmndi:BPMNEdge>
      <bpmndi:BPMNEdge id="Flow_12_di" bpmnElement="Flow_12">
        <di:waypoint x="1428" y="820" />
        <di:waypoint x="1750" y="820" />
      </bpmndi:BPMNEdge>
      <bpmndi:BPMNEdge id="Flow_13_di" bpmnElement="Flow_13">
        <di:waypoint x="1168" y="680" />
        <di:waypoint x="1215" y="680" />
      </bpmndi:BPMNEdge>
      <bpmndi:BPMNEdge id="Flow_14_di" bpmnElement="Flow_14">
        <di:waypoint x="1325" y="680" />
        <di:waypoint x="1385" y="680" />
        <bpmndi:BPMNLabel>
          <dc:Bounds x="1248" y="583" width="84" height="14" />
        </bpmndi:BPMNLabel>
      </bpmndi:BPMNEdge>
      <bpmndi:BPMNEdge id="Flow_15_di" bpmnElement="Flow_15">
        <di:waypoint x="1410" y="705" />
        <di:waypoint x="1410" y="802" />
        <bpmndi:BPMNLabel>
          <dc:Bounds x="1386" y="743" width="48" height="14" />
        </bpmndi:BPMNLabel>
      </bpmndi:BPMNEdge>
      <bpmndi:BPMNEdge id="Flow_16_di" bpmnElement="Flow_16">
        <di:waypoint x="1435" y="680" />
        <di:waypoint x="1472" y="680" />
        <bpmndi:BPMNLabel>
          <dc:Bounds x="1368" y="638" width="84" height="14" />
        </bpmndi:BPMNLabel>
      </bpmndi:BPMNEdge>
      <bpmndi:BPMNEdge id="Flow_18_di" bpmnElement="Flow_18">
        <di:waypoint x="1490" y="662" />
        <di:waypoint x="1490" y="530" />
        <bpmndi:BPMNLabel>
          <dc:Bounds x="1407" y="576" width="65" height="27" />
        </bpmndi:BPMNLabel>
      </bpmndi:BPMNEdge>
      <bpmndi:BPMNEdge id="Flow_23_di" bpmnElement="Flow_23">
        <di:waypoint x="1800" y="780" />
        <di:waypoint x="1800" y="270" />
      </bpmndi:BPMNEdge>
      <bpmndi:BPMNEdge id="Flow_24_di" bpmnElement="Flow_24">
        <di:waypoint x="1850" y="230" />
        <di:waypoint x="1912" y="230" />
      </bpmndi:BPMNEdge>
      <bpmndi:BPMNEdge id="Flow_17_di" bpmnElement="Flow_17">
        <di:waypoint x="1550" y="490" />
        <di:waypoint x="1650" y="490" />
        <di:waypoint x="1650" y="800" />
        <di:waypoint x="1750" y="800" />
      </bpmndi:BPMNEdge>
    </bpmndi:BPMNPlane>
  </bpmndi:BPMNDiagram>
</bpmn:definitions>$bpmn$,
 'Tiếp nhận và xử lý yêu cầu dịch vụ phòng',
 'Khách mở form yêu cầu, chọn loại và nhập nội dung (có thể quay lại), nhân viên buồng phòng nhận việc (nhắc nhở và leo thang lễ tân theo SLA), thực hiện và khách nhận thông báo hoàn tất.',
 true, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP)
ON CONFLICT (id, version) DO NOTHING;

-- 0.1.32 (task case kind, expand step) A task names the case it reports into by what that case is, not by the BPMN process
-- that draws it: GUEST_REQUEST (the guest's request case), CHECKOUT (the room's checkout case, for its inspection) or
-- OWN_WORK (the task's own work case, case_id = the task id). The BPMN process id and version stay analytic's to resolve.
-- This is the expand step of a two-release change, additive only, so the previous color keeps working for a week:
--   * case_kind is new and nullable, backfilled from process_id below;
--   * the trigger fills process_id and process_version from case_kind and case_id when the new backend leaves them empty
--     (the version is that of the case's first recorded event, else of the case as opened), and fills case_kind when the previous backend writes only
--     process_id. The V0_1_5 check and the unique index on (process_id, case_id) therefore keep holding unchanged.
-- Release 2 (a V*__contract_*.sql) drops process_id, process_version and this trigger, and rewrites the V0_1_5 check and the
-- unique index on case_kind and case_id, once no previous color runs.
ALTER TABLE requests ADD COLUMN IF NOT EXISTS case_kind text CHECK (case_kind IN ('GUEST_REQUEST', 'CHECKOUT', 'OWN_WORK'));

UPDATE requests
SET case_kind = CASE process_id
    WHEN 'Process_StaffTask' THEN 'OWN_WORK'
    WHEN 'Process_Checkout' THEN 'CHECKOUT'
    ELSE 'GUEST_REQUEST'
END
WHERE process_id IS NOT NULL AND case_kind IS NULL;

CREATE OR REPLACE FUNCTION requests_case_identity() RETURNS trigger LANGUAGE plpgsql AS $fn$
BEGIN
    IF NEW.process_id IS NULL AND NEW.case_kind IS NOT NULL AND NEW.case_id IS NOT NULL THEN
        NEW.process_id := CASE NEW.case_kind
            WHEN 'OWN_WORK' THEN 'Process_StaffTask'
            WHEN 'CHECKOUT' THEN 'Process_Checkout'
            ELSE 'Process_GuestServiceRequest'
        END;
        NEW.process_version := CASE NEW.case_kind
            WHEN 'OWN_WORK' THEN 1
            ELSE COALESCE(
                (SELECT o.process_version FROM diflow_outbox o
                 WHERE o.process_id = NEW.process_id AND o.case_id = NEW.case_id ORDER BY o.sequence LIMIT 1),
                (SELECT c.process_version FROM process_case_subjects c
                 WHERE c.process_id = NEW.process_id AND c.case_id = NEW.case_id))
        END;
        IF NEW.process_version IS NULL THEN
            RAISE EXCEPTION 'Case % of kind % is not recorded', NEW.case_id, NEW.case_kind USING ERRCODE = 'check_violation';
        END IF;
    ELSIF NEW.case_kind IS NULL AND NEW.process_id IS NOT NULL THEN
        NEW.case_kind := CASE NEW.process_id
            WHEN 'Process_StaffTask' THEN 'OWN_WORK'
            WHEN 'Process_Checkout' THEN 'CHECKOUT'
            ELSE 'GUEST_REQUEST'
        END;
    END IF;
    RETURN NEW;
END
$fn$;

CREATE OR REPLACE TRIGGER requests_case_identity_bi
    BEFORE INSERT OR UPDATE ON requests
    FOR EACH ROW EXECUTE FUNCTION requests_case_identity();

-- 0.1.32 (subscription combo term discounts) A published price keeps the Admin's input alongside the rounded whole-term
-- amount. Earlier versions keep their original prices and have no recorded discount. Additive only: the column is new and
-- nullable, and the previous backend never reads or writes it.
ALTER TABLE subscription_plan_prices
    ADD COLUMN IF NOT EXISTS discount_bps integer
        CHECK (discount_bps IS NULL OR (months IN (3, 6, 12) AND discount_bps BETWEEN 0 AND 9999));
