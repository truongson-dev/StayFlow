-- Upgrade v0.1.2 to v0.1.3: the guest QR hand-over notification of a desk check-in.
-- Flyway owns the transaction and schema history. Never edit V0_0_0, V0_1_0, V0_1_1 or V0_1_2.
SET LOCAL lock_timeout = '5s';
SET LOCAL statement_timeout = '15min';

-- A desk check-in hands the guest QR to the checking-in staff member's own app (GUEST_QR_READY). Like a guest checkout
-- request it has no task, channel or process source; the stay travels in params. Rerun-safe: the check is dropped
-- before it is added again.
ALTER TABLE notifications DROP CONSTRAINT IF EXISTS notifications_source_check;
ALTER TABLE notifications ADD CONSTRAINT notifications_source_check CHECK (
    (kind = 'CHANNEL_MESSAGE' AND request_id IS NULL AND channel_id IS NOT NULL AND message_id IS NOT NULL AND process_id IS NULL)
    OR (kind = 'PROCESS_BOTTLENECK' AND request_id IS NULL AND channel_id IS NULL AND message_id IS NULL AND process_id IS NOT NULL)
    OR (kind IN ('CHECKOUT_REQUESTED', 'WORK_SHIFT_ENDING', 'GUEST_QR_READY') AND request_id IS NULL AND channel_id IS NULL
        AND message_id IS NULL AND process_id IS NULL)
    OR (kind NOT IN ('CHANNEL_MESSAGE', 'PROCESS_BOTTLENECK', 'CHECKOUT_REQUESTED', 'WORK_SHIFT_ENDING', 'GUEST_QR_READY')
        AND request_id IS NOT NULL AND channel_id IS NULL AND message_id IS NULL AND process_id IS NULL)
);

-- ================================================================ v0.1.3 DiFlow delivery failures
-- A rejected DiFlow delivery keeps why it was rejected: the HTTP status, DiFlow's error code and message, at most
-- 500 characters and never personal data. Rows rejected before 0.1.3 keep a null reason. The partial index keeps the
-- failed-row count the dispatcher logs with every rejection independent of the outbox history.
ALTER TABLE diflow_outbox ADD COLUMN IF NOT EXISTS failure_reason text;
ALTER TABLE diflow_outbox DROP CONSTRAINT IF EXISTS diflow_outbox_check_10;
ALTER TABLE diflow_outbox ADD CONSTRAINT diflow_outbox_check_10 CHECK (
    failure_reason IS NULL OR (failed_at IS NOT NULL AND char_length(failure_reason) BETWEEN 1 AND 500));
CREATE INDEX IF NOT EXISTS diflow_outbox_failed ON diflow_outbox (failed_at) WHERE failed_at IS NOT NULL;

-- Before DiFlow 2.2.2 it answered 400 to the SUSPEND, RESUME and REASSIGN that a release, a reclaim or a reassignment
-- records on Task_PerformService, so those rows were marked failed and their cases never completed in DiFlow.
-- DiFlow 2.2.2 accepts them and resumes a case once the missing sequences arrive, so they are queued again for the
-- dispatcher. DiFlow 2.2.2 must be live before this runs. Only rows rejected before 0.1.3 (no reason) are touched,
-- which keeps a manual rerun from re-queuing a rejection recorded since; the attempt count is kept as history.
UPDATE diflow_outbox
SET failed_at = NULL, next_attempt_at = now(), updated_at = now()
WHERE failed_at IS NOT NULL AND failure_reason IS NULL AND lifecycle IN ('SUSPEND', 'RESUME', 'REASSIGN');

-- CI-05 Reverse Check In (OPERA Cloud): an in-house room checked in by mistake goes back to Due In on the business date
-- it was checked in. Like the other desk stay actions it is an explicit grant that the manager and receptionist templates
-- hold; existing staff memberships are not widened. Rerun-safe: both inserts skip rows already there.
INSERT INTO authorization_permissions(code, domain_code, name, staff_assignable, created_at, updated_at) VALUES
 ('booking.stay.reverse_check_in', 'booking', 'Reverse a check-in on its business date', true, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP)
ON CONFLICT (code) DO NOTHING;
INSERT INTO authorization_role_template_permissions(role_code, permission_code) VALUES
 ('manager', 'booking.stay.reverse_check_in'), ('receptionist', 'booking.stay.reverse_check_in')
ON CONFLICT (role_code, permission_code) DO NOTHING;

-- BPMN-02: a guest request case the PWA opened but never submitted waits at Task_BeginRequest until a once-a-minute
-- sweep aborts it (idle timeout or ended stay). The sweep finds the cases whose last event is that entry START, so it
-- reads the outbox by element and time instead of walking every case. Rerun-safe: IF NOT EXISTS.
CREATE INDEX IF NOT EXISTS diflow_outbox_element_timeline
    ON diflow_outbox (process_id, element_id, lifecycle, occurred_at);

-- ================================================================ v0.1.3 BPMN-04 check-in and checkout capture
-- The desk's first read of a guest declaration and its first correction of a declared person are stamped by the server,
-- once (a later read or correction keeps the first stamp); the check-in case is drawn from them. Declarations made
-- before 0.1.3 keep null stamps and their check-in is drawn at the moment the room checked in.
ALTER TABLE guest_checkin_groups
    ADD COLUMN IF NOT EXISTS desk_opened_at timestamptz,
    ADD COLUMN IF NOT EXISTS corrected_at timestamptz;

-- Analytics follows each departing booking room's checkout case: at most one open case per process and subject.
-- subject_id is the booking room; closed_at is set when the case ends or is aborted.
CREATE TABLE IF NOT EXISTS process_case_subjects (
    process_id text NOT NULL,
    subject_id text NOT NULL,
    case_id text NOT NULL,
    process_version integer NOT NULL,
    accommodation_id text NOT NULL,
    opened_at timestamptz NOT NULL,
    closed_at timestamptz,
    CONSTRAINT process_case_subjects_pkey PRIMARY KEY (process_id, case_id),
    CONSTRAINT process_case_subjects_check_1 CHECK (closed_at IS NULL OR closed_at >= opened_at),
    CONSTRAINT process_case_subjects_f1 FOREIGN KEY (process_id, process_version)
        REFERENCES bpmn_processes (id, version) ON DELETE RESTRICT,
    CONSTRAINT process_case_subjects_f2 FOREIGN KEY (accommodation_id) REFERENCES accommodations (id) ON DELETE RESTRICT
);
CREATE UNIQUE INDEX IF NOT EXISTS process_case_subjects_u1
    ON process_case_subjects (process_id, subject_id) WHERE closed_at IS NULL;

-- A checkout inspection reports into its room's checkout case like a guest request into its own. A guest request keeps
-- one task per case; a checkout case may see its inspection replaced (cancelled, then raised again), so the uniqueness
-- holds for guest requests only. Rerun-safe: the constraints are dropped before they are added again.
ALTER TABLE requests DROP CONSTRAINT IF EXISTS requests_check_3;
ALTER TABLE requests ADD CONSTRAINT requests_check_3 CHECK (
    case_id IS NULL OR (reservation_id IS NOT NULL AND created_by_staff_id IS NULL AND origin IN ('manual', 'checkout_inspection')));
ALTER TABLE requests DROP CONSTRAINT IF EXISTS requests_u2;
CREATE UNIQUE INDEX IF NOT EXISTS requests_u2 ON requests (process_id, case_id) WHERE origin = 'manual';

-- Check-in and checkout process models (DiFlow reads a version's XML once; a change is a new version, never an edit).
-- Rerun-safe: an existing version is kept.
INSERT INTO bpmn_processes (id, version, bpmn_file, name, description, is_active, created_at, updated_at) VALUES
('Process_CheckIn', 1, $bpmn$<?xml version="1.0" encoding="UTF-8"?>
<bpmn:definitions xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance" xmlns:bpmn="http://www.omg.org/spec/BPMN/20100524/MODEL" xmlns:bpmndi="http://www.omg.org/spec/BPMN/20100524/DI" xmlns:dc="http://www.omg.org/spec/DD/20100524/DC" xmlns:di="http://www.omg.org/spec/DD/20100524/DI" id="Definitions_CheckIn" targetNamespace="https://stayflow.diid.vn/bpmn/check-in">
  <bpmn:collaboration id="Collaboration_CheckIn">
    <bpmn:participant id="Participant_CheckIn" name="Quy trình check-in" processRef="Process_CheckIn" />
  </bpmn:collaboration>
  <bpmn:process id="Process_CheckIn" name="Quy trình check-in" isExecutable="false">
    <bpmn:laneSet id="LaneSet_CheckIn">
      <bpmn:lane id="Lane_Guest" name="Khách lưu trú">
        <bpmn:flowNodeRef>StartEvent_GuestArrives</bpmn:flowNodeRef>
        <bpmn:flowNodeRef>Task_GuestAccessPWA</bpmn:flowNodeRef>
        <bpmn:flowNodeRef>Task_GuestDeclareInfo</bpmn:flowNodeRef>
        <bpmn:flowNodeRef>Gateway_AddGuestMerge</bpmn:flowNodeRef>
        <bpmn:flowNodeRef>Gateway_AddGuest</bpmn:flowNodeRef>
        <bpmn:flowNodeRef>Task_AddGuestToGroup</bpmn:flowNodeRef>
        <bpmn:flowNodeRef>Task_CreateCheckInQR_Guest</bpmn:flowNodeRef>
        <bpmn:flowNodeRef>Task_PresentCheckInQR</bpmn:flowNodeRef>
        <bpmn:flowNodeRef>EndEvent_GuestGrantedAccess</bpmn:flowNodeRef>
      </bpmn:lane>
      <bpmn:lane id="Lane_Receptionist" name="Lễ tân">
        <bpmn:flowNodeRef>Task_ClassifyGuestFlow</bpmn:flowNodeRef>
        <bpmn:flowNodeRef>Gateway_GuestSelfDeclare</bpmn:flowNodeRef>
        <bpmn:flowNodeRef>Task_ReceptionistInputInfo</bpmn:flowNodeRef>
        <bpmn:flowNodeRef>Task_ScanOrEnterCheckInQR</bpmn:flowNodeRef>
        <bpmn:flowNodeRef>Gateway_CheckInQRJoin</bpmn:flowNodeRef>
        <bpmn:flowNodeRef>Task_MatchGuestInfo</bpmn:flowNodeRef>
        <bpmn:flowNodeRef>Gateway_InfoValid</bpmn:flowNodeRef>
        <bpmn:flowNodeRef>Task_EditGuestInfo</bpmn:flowNodeRef>
        <bpmn:flowNodeRef>Gateway_InfoJoin</bpmn:flowNodeRef>
        <bpmn:flowNodeRef>Task_CheckRoomAndSelect</bpmn:flowNodeRef>
        <bpmn:flowNodeRef>Task_AssignGuestsToRoom</bpmn:flowNodeRef>
        <bpmn:flowNodeRef>Task_ApproveCheckIn</bpmn:flowNodeRef>
        <bpmn:flowNodeRef>Task_ActivateInHouseAndCreateAccess</bpmn:flowNodeRef>
        <bpmn:flowNodeRef>Task_IssueAccessQR</bpmn:flowNodeRef>
      </bpmn:lane>
    </bpmn:laneSet>
    <bpmn:startEvent id="StartEvent_GuestArrives" name="Khách đến quầy lễ tân làm thủ tục check-in">
      <bpmn:outgoing>Flow_Start_To_Classify</bpmn:outgoing>
    </bpmn:startEvent>
    <bpmn:userTask id="Task_GuestAccessPWA" name="Truy cập PWA StayFlow dành cho khách đăng ký check-in">
      <bpmn:incoming>Flow_SelfDeclare_Yes_To_GuestPWA</bpmn:incoming>
      <bpmn:outgoing>Flow_GuestPWA_To_DeclareInfo</bpmn:outgoing>
    </bpmn:userTask>
    <bpmn:userTask id="Task_GuestDeclareInfo" name="Thực hiện khai báo thông tin cá nhân">
      <bpmn:incoming>Flow_GuestPWA_To_DeclareInfo</bpmn:incoming>
      <bpmn:outgoing>Flow_DeclareInfo_To_AddGuestMerge</bpmn:outgoing>
    </bpmn:userTask>
    <bpmn:exclusiveGateway id="Gateway_AddGuestMerge" name="Hợp luồng thêm người">
      <bpmn:incoming>Flow_DeclareInfo_To_AddGuestMerge</bpmn:incoming>
      <bpmn:incoming>Flow_AddGuestTask_Back_To_AddGuestMerge</bpmn:incoming>
      <bpmn:outgoing>Flow_AddGuestMerge_To_AddGuestGateway</bpmn:outgoing>
    </bpmn:exclusiveGateway>
    <bpmn:exclusiveGateway id="Gateway_AddGuest" name="Thêm người?" default="Flow_AddGuest_No_To_CreateQRGuest">
      <bpmn:incoming>Flow_AddGuestMerge_To_AddGuestGateway</bpmn:incoming>
      <bpmn:outgoing>Flow_AddGuest_Yes_To_AddGuestTask</bpmn:outgoing>
      <bpmn:outgoing>Flow_AddGuest_No_To_CreateQRGuest</bpmn:outgoing>
    </bpmn:exclusiveGateway>
    <bpmn:userTask id="Task_AddGuestToGroup" name="Thêm người đi cùng trên cùng máy">
      <bpmn:incoming>Flow_AddGuest_Yes_To_AddGuestTask</bpmn:incoming>
      <bpmn:outgoing>Flow_AddGuestTask_Back_To_AddGuestMerge</bpmn:outgoing>
    </bpmn:userTask>
    <bpmn:userTask id="Task_CreateCheckInQR_Guest" name="Bấm “Tạo mã check-in” – hệ thống sinh mã QR định danh">
      <bpmn:incoming>Flow_AddGuest_No_To_CreateQRGuest</bpmn:incoming>
      <bpmn:outgoing>Flow_CreateQRGuest_To_PresentQR</bpmn:outgoing>
    </bpmn:userTask>
    <bpmn:userTask id="Task_PresentCheckInQR" name="Xuất trình mã QR tại quầy lễ tân">
      <bpmn:incoming>Flow_CreateQRGuest_To_PresentQR</bpmn:incoming>
      <bpmn:outgoing>Flow_PresentQR_To_ScanOrEnter</bpmn:outgoing>
    </bpmn:userTask>
    <bpmn:endEvent id="EndEvent_GuestGrantedAccess" name="Khách được cấp quyền">
      <bpmn:incoming>Flow_IssueAccessQR_To_EndAccess</bpmn:incoming>
    </bpmn:endEvent>
    <bpmn:userTask id="Task_ClassifyGuestFlow" name="Phân loại luồng khách">
      <bpmn:incoming>Flow_Start_To_Classify</bpmn:incoming>
      <bpmn:outgoing>Flow_Classify_To_SelfDeclareGateway</bpmn:outgoing>
    </bpmn:userTask>
    <bpmn:exclusiveGateway id="Gateway_GuestSelfDeclare" name="Khách tự khai báo?" default="Flow_SelfDeclare_No_To_ReceptionistInput">
      <bpmn:incoming>Flow_Classify_To_SelfDeclareGateway</bpmn:incoming>
      <bpmn:outgoing>Flow_SelfDeclare_Yes_To_GuestPWA</bpmn:outgoing>
      <bpmn:outgoing>Flow_SelfDeclare_No_To_ReceptionistInput</bpmn:outgoing>
    </bpmn:exclusiveGateway>
    <bpmn:userTask id="Task_ReceptionistInputInfo" name="Nhập thông tin lưu trú thay cho khách trên Extension">
      <bpmn:incoming>Flow_SelfDeclare_No_To_ReceptionistInput</bpmn:incoming>
      <bpmn:outgoing>Flow_ReceptionistInput_To_CheckInQRJoin</bpmn:outgoing>
    </bpmn:userTask>
    <bpmn:userTask id="Task_ScanOrEnterCheckInQR" name="Dùng app StayFlow trên điện thoại quét mã QR, hoặc nhập mã trên Extension để hiển thị thông tin khách">
      <bpmn:incoming>Flow_PresentQR_To_ScanOrEnter</bpmn:incoming>
      <bpmn:outgoing>Flow_ScanOrEnter_To_CheckInQRJoin</bpmn:outgoing>
    </bpmn:userTask>
    <bpmn:exclusiveGateway id="Gateway_CheckInQRJoin" name="Hợp luồng thông tin khách">
      <bpmn:incoming>Flow_ScanOrEnter_To_CheckInQRJoin</bpmn:incoming>
      <bpmn:incoming>Flow_ReceptionistInput_To_CheckInQRJoin</bpmn:incoming>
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
    <bpmn:userTask id="Task_CheckRoomAndSelect" name="Kiểm tra trạng thái phòng trên hệ thống nội bộ của khách sạn và chọn phòng">
      <bpmn:incoming>Flow_InfoJoin_To_CheckRoom</bpmn:incoming>
      <bpmn:outgoing>Flow_CheckRoom_To_AssignGuests</bpmn:outgoing>
    </bpmn:userTask>
    <bpmn:userTask id="Task_AssignGuestsToRoom" name="Gán các khách lưu trú vào phòng đã được chọn">
      <bpmn:incoming>Flow_CheckRoom_To_AssignGuests</bpmn:incoming>
      <bpmn:outgoing>Flow_AssignGuests_To_Approve</bpmn:outgoing>
    </bpmn:userTask>
    <bpmn:userTask id="Task_ApproveCheckIn" name="Xác nhận approve check-in trên Extension">
      <bpmn:incoming>Flow_AssignGuests_To_Approve</bpmn:incoming>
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
    <bpmn:sequenceFlow id="Flow_Start_To_Classify" sourceRef="StartEvent_GuestArrives" targetRef="Task_ClassifyGuestFlow" />
    <bpmn:sequenceFlow id="Flow_Classify_To_SelfDeclareGateway" sourceRef="Task_ClassifyGuestFlow" targetRef="Gateway_GuestSelfDeclare" />
    <bpmn:sequenceFlow id="Flow_SelfDeclare_Yes_To_GuestPWA" name="Khách tự khai báo thông qua PWA" sourceRef="Gateway_GuestSelfDeclare" targetRef="Task_GuestAccessPWA">
      <bpmn:conditionExpression xsi:type="bpmn:tFormalExpression">${selfDeclared}</bpmn:conditionExpression>
    </bpmn:sequenceFlow>
    <bpmn:sequenceFlow id="Flow_SelfDeclare_No_To_ReceptionistInput" name="Chưa khai báo, lễ tân làm cho khách" sourceRef="Gateway_GuestSelfDeclare" targetRef="Task_ReceptionistInputInfo" />
    <bpmn:sequenceFlow id="Flow_GuestPWA_To_DeclareInfo" sourceRef="Task_GuestAccessPWA" targetRef="Task_GuestDeclareInfo" />
    <bpmn:sequenceFlow id="Flow_DeclareInfo_To_AddGuestMerge" sourceRef="Task_GuestDeclareInfo" targetRef="Gateway_AddGuestMerge" />
    <bpmn:sequenceFlow id="Flow_AddGuestMerge_To_AddGuestGateway" sourceRef="Gateway_AddGuestMerge" targetRef="Gateway_AddGuest" />
    <bpmn:sequenceFlow id="Flow_AddGuest_Yes_To_AddGuestTask" name="Có" sourceRef="Gateway_AddGuest" targetRef="Task_AddGuestToGroup">
      <bpmn:conditionExpression xsi:type="bpmn:tFormalExpression">${moreCompanions}</bpmn:conditionExpression>
    </bpmn:sequenceFlow>
    <bpmn:sequenceFlow id="Flow_AddGuestTask_Back_To_AddGuestMerge" sourceRef="Task_AddGuestToGroup" targetRef="Gateway_AddGuestMerge" />
    <bpmn:sequenceFlow id="Flow_AddGuest_No_To_CreateQRGuest" name="Không" sourceRef="Gateway_AddGuest" targetRef="Task_CreateCheckInQR_Guest" />
    <bpmn:sequenceFlow id="Flow_CreateQRGuest_To_PresentQR" sourceRef="Task_CreateCheckInQR_Guest" targetRef="Task_PresentCheckInQR" />
    <bpmn:sequenceFlow id="Flow_PresentQR_To_ScanOrEnter" sourceRef="Task_PresentCheckInQR" targetRef="Task_ScanOrEnterCheckInQR" />
    <bpmn:sequenceFlow id="Flow_ScanOrEnter_To_CheckInQRJoin" sourceRef="Task_ScanOrEnterCheckInQR" targetRef="Gateway_CheckInQRJoin" />
    <bpmn:sequenceFlow id="Flow_ReceptionistInput_To_CheckInQRJoin" sourceRef="Task_ReceptionistInputInfo" targetRef="Gateway_CheckInQRJoin" />
    <bpmn:sequenceFlow id="Flow_CheckInQRJoin_To_MatchInfo" sourceRef="Gateway_CheckInQRJoin" targetRef="Task_MatchGuestInfo" />
    <bpmn:sequenceFlow id="Flow_MatchInfo_To_InfoValid" sourceRef="Task_MatchGuestInfo" targetRef="Gateway_InfoValid" />
    <bpmn:sequenceFlow id="Flow_InfoInvalid_To_EditInfo" name="Không hợp lệ" sourceRef="Gateway_InfoValid" targetRef="Task_EditGuestInfo">
      <bpmn:conditionExpression xsi:type="bpmn:tFormalExpression">${!infoValid}</bpmn:conditionExpression>
    </bpmn:sequenceFlow>
    <bpmn:sequenceFlow id="Flow_InfoValid_To_InfoJoin" name="Hợp lệ" sourceRef="Gateway_InfoValid" targetRef="Gateway_InfoJoin" />
    <bpmn:sequenceFlow id="Flow_EditInfo_To_InfoJoin" sourceRef="Task_EditGuestInfo" targetRef="Gateway_InfoJoin" />
    <bpmn:sequenceFlow id="Flow_InfoJoin_To_CheckRoom" sourceRef="Gateway_InfoJoin" targetRef="Task_CheckRoomAndSelect" />
    <bpmn:sequenceFlow id="Flow_CheckRoom_To_AssignGuests" sourceRef="Task_CheckRoomAndSelect" targetRef="Task_AssignGuestsToRoom" />
    <bpmn:sequenceFlow id="Flow_AssignGuests_To_Approve" sourceRef="Task_AssignGuestsToRoom" targetRef="Task_ApproveCheckIn" />
    <bpmn:sequenceFlow id="Flow_Approve_To_Activate" sourceRef="Task_ApproveCheckIn" targetRef="Task_ActivateInHouseAndCreateAccess" />
    <bpmn:sequenceFlow id="Flow_Activate_To_IssueAccessQR" sourceRef="Task_ActivateInHouseAndCreateAccess" targetRef="Task_IssueAccessQR" />
    <bpmn:sequenceFlow id="Flow_IssueAccessQR_To_EndAccess" sourceRef="Task_IssueAccessQR" targetRef="EndEvent_GuestGrantedAccess" />
  </bpmn:process>
  <bpmndi:BPMNDiagram id="BPMNDiagram_CheckIn">
    <bpmndi:BPMNPlane id="BPMNPlane_CheckIn" bpmnElement="Collaboration_CheckIn">
      <bpmndi:BPMNShape id="Participant_CheckIn_di" bpmnElement="Participant_CheckIn" isHorizontal="true">
        <dc:Bounds x="160" y="60" width="3510" height="560" />
      </bpmndi:BPMNShape>
      <bpmndi:BPMNShape id="Lane_Guest_di" bpmnElement="Lane_Guest" isHorizontal="true">
        <dc:Bounds x="190" y="60" width="3480" height="280" />
      </bpmndi:BPMNShape>
      <bpmndi:BPMNShape id="Lane_Receptionist_di" bpmnElement="Lane_Receptionist" isHorizontal="true">
        <dc:Bounds x="190" y="340" width="3480" height="280" />
      </bpmndi:BPMNShape>
      <bpmndi:BPMNShape id="StartEvent_GuestArrives_di" bpmnElement="StartEvent_GuestArrives">
        <dc:Bounds x="252" y="242" width="36" height="36" />
        <bpmndi:BPMNLabel>
          <dc:Bounds x="215" y="283" width="110" height="42" />
        </bpmndi:BPMNLabel>
      </bpmndi:BPMNShape>
      <bpmndi:BPMNShape id="Task_GuestAccessPWA_di" bpmnElement="Task_GuestAccessPWA">
        <dc:Bounds x="695" y="220" width="110" height="80" />
      </bpmndi:BPMNShape>
      <bpmndi:BPMNShape id="Task_GuestDeclareInfo_di" bpmnElement="Task_GuestDeclareInfo">
        <dc:Bounds x="855" y="220" width="110" height="80" />
      </bpmndi:BPMNShape>
      <bpmndi:BPMNShape id="Gateway_AddGuestMerge_di" bpmnElement="Gateway_AddGuestMerge" isMarkerVisible="true">
        <dc:Bounds x="1045" y="235" width="50" height="50" />
        <bpmndi:BPMNLabel>
          <dc:Bounds x="1015" y="290" width="110" height="28" />
        </bpmndi:BPMNLabel>
      </bpmndi:BPMNShape>
      <bpmndi:BPMNShape id="Gateway_AddGuest_di" bpmnElement="Gateway_AddGuest" isMarkerVisible="true">
        <dc:Bounds x="1205" y="235" width="50" height="50" />
        <bpmndi:BPMNLabel>
          <dc:Bounds x="1175" y="290" width="110" height="14" />
        </bpmndi:BPMNLabel>
      </bpmndi:BPMNShape>
      <bpmndi:BPMNShape id="Task_AddGuestToGroup_di" bpmnElement="Task_AddGuestToGroup">
        <dc:Bounds x="1095" y="100" width="110" height="80" />
      </bpmndi:BPMNShape>
      <bpmndi:BPMNShape id="Task_CreateCheckInQR_Guest_di" bpmnElement="Task_CreateCheckInQR_Guest">
        <dc:Bounds x="1335" y="220" width="110" height="80" />
      </bpmndi:BPMNShape>
      <bpmndi:BPMNShape id="Task_PresentCheckInQR_di" bpmnElement="Task_PresentCheckInQR">
        <dc:Bounds x="1495" y="220" width="110" height="80" />
      </bpmndi:BPMNShape>
      <bpmndi:BPMNShape id="EndEvent_GuestGrantedAccess_di" bpmnElement="EndEvent_GuestGrantedAccess">
        <dc:Bounds x="3452" y="242" width="36" height="36" />
        <bpmndi:BPMNLabel>
          <dc:Bounds x="3415" y="209" width="110" height="28" />
        </bpmndi:BPMNLabel>
      </bpmndi:BPMNShape>
      <bpmndi:BPMNShape id="Task_ClassifyGuestFlow_di" bpmnElement="Task_ClassifyGuestFlow">
        <dc:Bounds x="375" y="380" width="110" height="80" />
      </bpmndi:BPMNShape>
      <bpmndi:BPMNShape id="Gateway_GuestSelfDeclare_di" bpmnElement="Gateway_GuestSelfDeclare" isMarkerVisible="true">
        <dc:Bounds x="565" y="395" width="50" height="50" />
        <bpmndi:BPMNLabel>
          <dc:Bounds x="620" y="381" width="110" height="14" />
        </bpmndi:BPMNLabel>
      </bpmndi:BPMNShape>
      <bpmndi:BPMNShape id="Task_ReceptionistInputInfo_di" bpmnElement="Task_ReceptionistInputInfo">
        <dc:Bounds x="695" y="500" width="110" height="80" />
      </bpmndi:BPMNShape>
      <bpmndi:BPMNShape id="Task_ScanOrEnterCheckInQR_di" bpmnElement="Task_ScanOrEnterCheckInQR">
        <dc:Bounds x="1655" y="380" width="110" height="80" />
      </bpmndi:BPMNShape>
      <bpmndi:BPMNShape id="Gateway_CheckInQRJoin_di" bpmnElement="Gateway_CheckInQRJoin" isMarkerVisible="true">
        <dc:Bounds x="1845" y="395" width="50" height="50" />
        <bpmndi:BPMNLabel>
          <dc:Bounds x="1815" y="362" width="110" height="28" />
        </bpmndi:BPMNLabel>
      </bpmndi:BPMNShape>
      <bpmndi:BPMNShape id="Task_MatchGuestInfo_di" bpmnElement="Task_MatchGuestInfo">
        <dc:Bounds x="1975" y="380" width="110" height="80" />
      </bpmndi:BPMNShape>
      <bpmndi:BPMNShape id="Gateway_InfoValid_di" bpmnElement="Gateway_InfoValid" isMarkerVisible="true">
        <dc:Bounds x="2165" y="395" width="50" height="50" />
        <bpmndi:BPMNLabel>
          <dc:Bounds x="2135" y="376" width="110" height="14" />
        </bpmndi:BPMNLabel>
      </bpmndi:BPMNShape>
      <bpmndi:BPMNShape id="Task_EditGuestInfo_di" bpmnElement="Task_EditGuestInfo">
        <dc:Bounds x="2295" y="500" width="110" height="80" />
      </bpmndi:BPMNShape>
      <bpmndi:BPMNShape id="Gateway_InfoJoin_di" bpmnElement="Gateway_InfoJoin" isMarkerVisible="true">
        <dc:Bounds x="2485" y="395" width="50" height="50" />
        <bpmndi:BPMNLabel>
          <dc:Bounds x="2455" y="362" width="110" height="28" />
        </bpmndi:BPMNLabel>
      </bpmndi:BPMNShape>
      <bpmndi:BPMNShape id="Task_CheckRoomAndSelect_di" bpmnElement="Task_CheckRoomAndSelect">
        <dc:Bounds x="2615" y="380" width="110" height="80" />
      </bpmndi:BPMNShape>
      <bpmndi:BPMNShape id="Task_AssignGuestsToRoom_di" bpmnElement="Task_AssignGuestsToRoom">
        <dc:Bounds x="2775" y="380" width="110" height="80" />
      </bpmndi:BPMNShape>
      <bpmndi:BPMNShape id="Task_ApproveCheckIn_di" bpmnElement="Task_ApproveCheckIn">
        <dc:Bounds x="2935" y="380" width="110" height="80" />
      </bpmndi:BPMNShape>
      <bpmndi:BPMNShape id="Task_ActivateInHouseAndCreateAccess_di" bpmnElement="Task_ActivateInHouseAndCreateAccess">
        <dc:Bounds x="3095" y="380" width="110" height="80" />
      </bpmndi:BPMNShape>
      <bpmndi:BPMNShape id="Task_IssueAccessQR_di" bpmnElement="Task_IssueAccessQR">
        <dc:Bounds x="3255" y="380" width="110" height="80" />
      </bpmndi:BPMNShape>
      <bpmndi:BPMNEdge id="Flow_Start_To_Classify_di" bpmnElement="Flow_Start_To_Classify">
        <di:waypoint x="288" y="260" />
        <di:waypoint x="350" y="260" />
        <di:waypoint x="350" y="420" />
        <di:waypoint x="375" y="420" />
      </bpmndi:BPMNEdge>
      <bpmndi:BPMNEdge id="Flow_Classify_To_SelfDeclareGateway_di" bpmnElement="Flow_Classify_To_SelfDeclareGateway">
        <di:waypoint x="485" y="420" />
        <di:waypoint x="565" y="420" />
      </bpmndi:BPMNEdge>
      <bpmndi:BPMNEdge id="Flow_SelfDeclare_Yes_To_GuestPWA_di" bpmnElement="Flow_SelfDeclare_Yes_To_GuestPWA">
        <di:waypoint x="590" y="395" />
        <di:waypoint x="590" y="260" />
        <di:waypoint x="695" y="260" />
        <bpmndi:BPMNLabel>
          <dc:Bounds x="596" y="215" width="90" height="42" />
        </bpmndi:BPMNLabel>
      </bpmndi:BPMNEdge>
      <bpmndi:BPMNEdge id="Flow_SelfDeclare_No_To_ReceptionistInput_di" bpmnElement="Flow_SelfDeclare_No_To_ReceptionistInput">
        <di:waypoint x="590" y="445" />
        <di:waypoint x="590" y="540" />
        <di:waypoint x="695" y="540" />
        <bpmndi:BPMNLabel>
          <dc:Bounds x="596" y="495" width="90" height="42" />
        </bpmndi:BPMNLabel>
      </bpmndi:BPMNEdge>
      <bpmndi:BPMNEdge id="Flow_GuestPWA_To_DeclareInfo_di" bpmnElement="Flow_GuestPWA_To_DeclareInfo">
        <di:waypoint x="805" y="260" />
        <di:waypoint x="855" y="260" />
      </bpmndi:BPMNEdge>
      <bpmndi:BPMNEdge id="Flow_DeclareInfo_To_AddGuestMerge_di" bpmnElement="Flow_DeclareInfo_To_AddGuestMerge">
        <di:waypoint x="965" y="260" />
        <di:waypoint x="1045" y="260" />
      </bpmndi:BPMNEdge>
      <bpmndi:BPMNEdge id="Flow_AddGuestMerge_To_AddGuestGateway_di" bpmnElement="Flow_AddGuestMerge_To_AddGuestGateway">
        <di:waypoint x="1095" y="260" />
        <di:waypoint x="1205" y="260" />
      </bpmndi:BPMNEdge>
      <bpmndi:BPMNEdge id="Flow_AddGuest_Yes_To_AddGuestTask_di" bpmnElement="Flow_AddGuest_Yes_To_AddGuestTask">
        <di:waypoint x="1230" y="235" />
        <di:waypoint x="1230" y="140" />
        <di:waypoint x="1205" y="140" />
        <bpmndi:BPMNLabel>
          <dc:Bounds x="1211" y="123" width="22" height="14" />
        </bpmndi:BPMNLabel>
      </bpmndi:BPMNEdge>
      <bpmndi:BPMNEdge id="Flow_AddGuestTask_Back_To_AddGuestMerge_di" bpmnElement="Flow_AddGuestTask_Back_To_AddGuestMerge">
        <di:waypoint x="1095" y="140" />
        <di:waypoint x="1070" y="140" />
        <di:waypoint x="1070" y="235" />
      </bpmndi:BPMNEdge>
      <bpmndi:BPMNEdge id="Flow_AddGuest_No_To_CreateQRGuest_di" bpmnElement="Flow_AddGuest_No_To_CreateQRGuest">
        <di:waypoint x="1255" y="260" />
        <di:waypoint x="1335" y="260" />
        <bpmndi:BPMNLabel>
          <dc:Bounds x="1259" y="243" width="40" height="14" />
        </bpmndi:BPMNLabel>
      </bpmndi:BPMNEdge>
      <bpmndi:BPMNEdge id="Flow_CreateQRGuest_To_PresentQR_di" bpmnElement="Flow_CreateQRGuest_To_PresentQR">
        <di:waypoint x="1445" y="260" />
        <di:waypoint x="1495" y="260" />
      </bpmndi:BPMNEdge>
      <bpmndi:BPMNEdge id="Flow_PresentQR_To_ScanOrEnter_di" bpmnElement="Flow_PresentQR_To_ScanOrEnter">
        <di:waypoint x="1605" y="260" />
        <di:waypoint x="1630" y="260" />
        <di:waypoint x="1630" y="420" />
        <di:waypoint x="1655" y="420" />
      </bpmndi:BPMNEdge>
      <bpmndi:BPMNEdge id="Flow_ScanOrEnter_To_CheckInQRJoin_di" bpmnElement="Flow_ScanOrEnter_To_CheckInQRJoin">
        <di:waypoint x="1765" y="420" />
        <di:waypoint x="1845" y="420" />
      </bpmndi:BPMNEdge>
      <bpmndi:BPMNEdge id="Flow_ReceptionistInput_To_CheckInQRJoin_di" bpmnElement="Flow_ReceptionistInput_To_CheckInQRJoin">
        <di:waypoint x="805" y="540" />
        <di:waypoint x="1870" y="540" />
        <di:waypoint x="1870" y="445" />
      </bpmndi:BPMNEdge>
      <bpmndi:BPMNEdge id="Flow_CheckInQRJoin_To_MatchInfo_di" bpmnElement="Flow_CheckInQRJoin_To_MatchInfo">
        <di:waypoint x="1895" y="420" />
        <di:waypoint x="1975" y="420" />
      </bpmndi:BPMNEdge>
      <bpmndi:BPMNEdge id="Flow_MatchInfo_To_InfoValid_di" bpmnElement="Flow_MatchInfo_To_InfoValid">
        <di:waypoint x="2085" y="420" />
        <di:waypoint x="2165" y="420" />
      </bpmndi:BPMNEdge>
      <bpmndi:BPMNEdge id="Flow_InfoInvalid_To_EditInfo_di" bpmnElement="Flow_InfoInvalid_To_EditInfo">
        <di:waypoint x="2190" y="445" />
        <di:waypoint x="2190" y="540" />
        <di:waypoint x="2295" y="540" />
        <bpmndi:BPMNLabel>
          <dc:Bounds x="2196" y="523" width="82" height="14" />
        </bpmndi:BPMNLabel>
      </bpmndi:BPMNEdge>
      <bpmndi:BPMNEdge id="Flow_InfoValid_To_InfoJoin_di" bpmnElement="Flow_InfoValid_To_InfoJoin">
        <di:waypoint x="2215" y="420" />
        <di:waypoint x="2485" y="420" />
        <bpmndi:BPMNLabel>
          <dc:Bounds x="2219" y="403" width="46" height="14" />
        </bpmndi:BPMNLabel>
      </bpmndi:BPMNEdge>
      <bpmndi:BPMNEdge id="Flow_EditInfo_To_InfoJoin_di" bpmnElement="Flow_EditInfo_To_InfoJoin">
        <di:waypoint x="2405" y="540" />
        <di:waypoint x="2510" y="540" />
        <di:waypoint x="2510" y="445" />
      </bpmndi:BPMNEdge>
      <bpmndi:BPMNEdge id="Flow_InfoJoin_To_CheckRoom_di" bpmnElement="Flow_InfoJoin_To_CheckRoom">
        <di:waypoint x="2535" y="420" />
        <di:waypoint x="2615" y="420" />
      </bpmndi:BPMNEdge>
      <bpmndi:BPMNEdge id="Flow_CheckRoom_To_AssignGuests_di" bpmnElement="Flow_CheckRoom_To_AssignGuests">
        <di:waypoint x="2725" y="420" />
        <di:waypoint x="2775" y="420" />
      </bpmndi:BPMNEdge>
      <bpmndi:BPMNEdge id="Flow_AssignGuests_To_Approve_di" bpmnElement="Flow_AssignGuests_To_Approve">
        <di:waypoint x="2885" y="420" />
        <di:waypoint x="2935" y="420" />
      </bpmndi:BPMNEdge>
      <bpmndi:BPMNEdge id="Flow_Approve_To_Activate_di" bpmnElement="Flow_Approve_To_Activate">
        <di:waypoint x="3045" y="420" />
        <di:waypoint x="3095" y="420" />
      </bpmndi:BPMNEdge>
      <bpmndi:BPMNEdge id="Flow_Activate_To_IssueAccessQR_di" bpmnElement="Flow_Activate_To_IssueAccessQR">
        <di:waypoint x="3205" y="420" />
        <di:waypoint x="3255" y="420" />
      </bpmndi:BPMNEdge>
      <bpmndi:BPMNEdge id="Flow_IssueAccessQR_To_EndAccess_di" bpmnElement="Flow_IssueAccessQR_To_EndAccess">
        <di:waypoint x="3365" y="420" />
        <di:waypoint x="3427" y="420" />
        <di:waypoint x="3427" y="260" />
        <di:waypoint x="3452" y="260" />
      </bpmndi:BPMNEdge>
    </bpmndi:BPMNPlane>
  </bpmndi:BPMNDiagram>
</bpmn:definitions>$bpmn$,
 'Nhận phòng',
 'Khách khai báo trên PWA hoặc lễ tân nhập tại quầy, lễ tân đối chiếu và sửa thông tin, chọn phòng, duyệt nhận phòng và cấp mã QR.',
 true, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP),
('Process_Checkout', 1, $bpmn$<?xml version="1.0" encoding="UTF-8"?>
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
        <bpmn:flowNodeRef>Task_SummarizeCharges</bpmn:flowNodeRef>
        <bpmn:flowNodeRef>Gateway_CheckoutScope</bpmn:flowNodeRef>
        <bpmn:flowNodeRef>Task_PrintInvoiceConfirm</bpmn:flowNodeRef>
        <bpmn:flowNodeRef>Gateway_Balance</bpmn:flowNodeRef>
        <bpmn:flowNodeRef>Task_TransferToReceivable</bpmn:flowNodeRef>
        <bpmn:flowNodeRef>Task_CollectPayment</bpmn:flowNodeRef>
        <bpmn:flowNodeRef>Task_RefundPayment</bpmn:flowNodeRef>
        <bpmn:flowNodeRef>Gateway_MergePayment</bpmn:flowNodeRef>
        <bpmn:flowNodeRef>Task_FinalizeCheckout</bpmn:flowNodeRef>
        <bpmn:flowNodeRef>Task_RequestEinvoiceDraft</bpmn:flowNodeRef>
        <bpmn:flowNodeRef>Gateway_MergeScope</bpmn:flowNodeRef>
        <bpmn:flowNodeRef>Task_UpdateRoomNeedCleaning</bpmn:flowNodeRef>
        <bpmn:flowNodeRef>End_Checkout</bpmn:flowNodeRef>
      </bpmn:lane>
      <bpmn:lane id="Lane_Guest" name="Khách lưu trú">
        <bpmn:flowNodeRef>Start_CheckoutRequest</bpmn:flowNodeRef>
        <bpmn:flowNodeRef>Task_GuestRequestPWA</bpmn:flowNodeRef>
        <bpmn:flowNodeRef>Task_ReturnKey</bpmn:flowNodeRef>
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
    <bpmn:sequenceFlow id="Flow_35" sourceRef="Gateway_MergeInspection" targetRef="Task_SummarizeCharges" />
    <bpmn:sequenceFlow id="Flow_16" sourceRef="Task_SummarizeCharges" targetRef="Gateway_CheckoutScope" />
    <bpmn:sequenceFlow id="Flow_17" name="Cả booking" sourceRef="Gateway_CheckoutScope" targetRef="Task_PrintInvoiceConfirm" />
    <bpmn:sequenceFlow id="Flow_36" name="Trả riêng" sourceRef="Gateway_CheckoutScope" targetRef="Gateway_MergeScope">
      <bpmn:conditionExpression xsi:type="bpmn:tFormalExpression">${scope == 'ROOM'}</bpmn:conditionExpression>
    </bpmn:sequenceFlow>
    <bpmn:sequenceFlow id="Flow_37" sourceRef="Task_PrintInvoiceConfirm" targetRef="Gateway_Balance" />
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
        <dc:Bounds x="160" y="60" width="4790" height="1200" />
      </bpmndi:BPMNShape>
      <bpmndi:BPMNShape id="Lane_Housekeeping_di" bpmnElement="Lane_Housekeeping" isHorizontal="true">
        <dc:Bounds x="190" y="60" width="4760" height="400" />
      </bpmndi:BPMNShape>
      <bpmndi:BPMNShape id="Lane_Reception_di" bpmnElement="Lane_Reception" isHorizontal="true">
        <dc:Bounds x="190" y="460" width="4760" height="640" />
      </bpmndi:BPMNShape>
      <bpmndi:BPMNShape id="Lane_Guest_di" bpmnElement="Lane_Guest" isHorizontal="true">
        <dc:Bounds x="190" y="1100" width="4760" height="160" />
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
        <dc:Bounds x="3895" y="1140" width="110" height="80" />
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
      <bpmndi:BPMNShape id="Task_SummarizeCharges_di" bpmnElement="Task_SummarizeCharges">
        <dc:Bounds x="2935" y="740" width="110" height="80" />
      </bpmndi:BPMNShape>
      <bpmndi:BPMNShape id="Gateway_CheckoutScope_di" bpmnElement="Gateway_CheckoutScope" isMarkerVisible="true">
        <dc:Bounds x="3125" y="755" width="50" height="50" />
        <bpmndi:BPMNLabel>
          <dc:Bounds x="3095" y="722" width="110" height="28" />
        </bpmndi:BPMNLabel>
      </bpmndi:BPMNShape>
      <bpmndi:BPMNShape id="Task_PrintInvoiceConfirm_di" bpmnElement="Task_PrintInvoiceConfirm">
        <dc:Bounds x="3255" y="740" width="110" height="80" />
      </bpmndi:BPMNShape>
      <bpmndi:BPMNShape id="Gateway_Balance_di" bpmnElement="Gateway_Balance" isMarkerVisible="true">
        <dc:Bounds x="3445" y="755" width="50" height="50" />
        <bpmndi:BPMNLabel>
          <dc:Bounds x="3500" y="741" width="110" height="14" />
        </bpmndi:BPMNLabel>
      </bpmndi:BPMNShape>
      <bpmndi:BPMNShape id="Task_TransferToReceivable_di" bpmnElement="Task_TransferToReceivable">
        <dc:Bounds x="3575" y="500" width="110" height="80" />
      </bpmndi:BPMNShape>
      <bpmndi:BPMNShape id="Task_CollectPayment_di" bpmnElement="Task_CollectPayment">
        <dc:Bounds x="3575" y="620" width="110" height="80" />
      </bpmndi:BPMNShape>
      <bpmndi:BPMNShape id="Task_RefundPayment_di" bpmnElement="Task_RefundPayment">
        <dc:Bounds x="3575" y="860" width="110" height="80" />
      </bpmndi:BPMNShape>
      <bpmndi:BPMNShape id="Gateway_MergePayment_di" bpmnElement="Gateway_MergePayment" isMarkerVisible="true">
        <dc:Bounds x="3765" y="755" width="50" height="50" />
        <bpmndi:BPMNLabel>
          <dc:Bounds x="3820" y="727" width="110" height="28" />
        </bpmndi:BPMNLabel>
      </bpmndi:BPMNShape>
      <bpmndi:BPMNShape id="Task_FinalizeCheckout_di" bpmnElement="Task_FinalizeCheckout">
        <dc:Bounds x="4055" y="740" width="110" height="80" />
      </bpmndi:BPMNShape>
      <bpmndi:BPMNShape id="Task_RequestEinvoiceDraft_di" bpmnElement="Task_RequestEinvoiceDraft">
        <dc:Bounds x="4215" y="740" width="110" height="80" />
      </bpmndi:BPMNShape>
      <bpmndi:BPMNShape id="Gateway_MergeScope_di" bpmnElement="Gateway_MergeScope" isMarkerVisible="true">
        <dc:Bounds x="4405" y="755" width="50" height="50" />
        <bpmndi:BPMNLabel>
          <dc:Bounds x="4375" y="722" width="110" height="28" />
        </bpmndi:BPMNLabel>
      </bpmndi:BPMNShape>
      <bpmndi:BPMNShape id="Task_UpdateRoomNeedCleaning_di" bpmnElement="Task_UpdateRoomNeedCleaning">
        <dc:Bounds x="4535" y="740" width="110" height="80" />
      </bpmndi:BPMNShape>
      <bpmndi:BPMNShape id="End_Checkout_di" bpmnElement="End_Checkout">
        <dc:Bounds x="4732" y="762" width="36" height="36" />
        <bpmndi:BPMNLabel>
          <dc:Bounds x="4695" y="803" width="110" height="14" />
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
      <bpmndi:BPMNEdge id="Flow_35_di" bpmnElement="Flow_35">
        <di:waypoint x="2855" y="780" />
        <di:waypoint x="2935" y="780" />
      </bpmndi:BPMNEdge>
      <bpmndi:BPMNEdge id="Flow_16_di" bpmnElement="Flow_16">
        <di:waypoint x="3045" y="780" />
        <di:waypoint x="3125" y="780" />
      </bpmndi:BPMNEdge>
      <bpmndi:BPMNEdge id="Flow_17_di" bpmnElement="Flow_17">
        <di:waypoint x="3175" y="780" />
        <di:waypoint x="3255" y="780" />
        <bpmndi:BPMNLabel>
          <dc:Bounds x="3179" y="763" width="70" height="14" />
        </bpmndi:BPMNLabel>
      </bpmndi:BPMNEdge>
      <bpmndi:BPMNEdge id="Flow_36_di" bpmnElement="Flow_36">
        <di:waypoint x="3150" y="805" />
        <di:waypoint x="3150" y="1020" />
        <di:waypoint x="4430" y="1020" />
        <di:waypoint x="4430" y="805" />
        <bpmndi:BPMNLabel>
          <dc:Bounds x="3156" y="1003" width="64" height="14" />
        </bpmndi:BPMNLabel>
      </bpmndi:BPMNEdge>
      <bpmndi:BPMNEdge id="Flow_37_di" bpmnElement="Flow_37">
        <di:waypoint x="3365" y="780" />
        <di:waypoint x="3445" y="780" />
      </bpmndi:BPMNEdge>
      <bpmndi:BPMNEdge id="Flow_18_di" bpmnElement="Flow_18">
        <di:waypoint x="3470" y="755" />
        <di:waypoint x="3470" y="660" />
        <di:waypoint x="3575" y="660" />
        <bpmndi:BPMNLabel>
          <dc:Bounds x="3476" y="643" width="90" height="28" />
        </bpmndi:BPMNLabel>
      </bpmndi:BPMNEdge>
      <bpmndi:BPMNEdge id="Flow_38_di" bpmnElement="Flow_38">
        <di:waypoint x="3470" y="755" />
        <di:waypoint x="3470" y="540" />
        <di:waypoint x="3575" y="540" />
        <bpmndi:BPMNLabel>
          <dc:Bounds x="3476" y="523" width="90" height="28" />
        </bpmndi:BPMNLabel>
      </bpmndi:BPMNEdge>
      <bpmndi:BPMNEdge id="Flow_39_di" bpmnElement="Flow_39">
        <di:waypoint x="3470" y="805" />
        <di:waypoint x="3470" y="900" />
        <di:waypoint x="3575" y="900" />
        <bpmndi:BPMNLabel>
          <dc:Bounds x="3476" y="883" width="90" height="28" />
        </bpmndi:BPMNLabel>
      </bpmndi:BPMNEdge>
      <bpmndi:BPMNEdge id="Flow_20_di" bpmnElement="Flow_20">
        <di:waypoint x="3495" y="780" />
        <di:waypoint x="3765" y="780" />
        <bpmndi:BPMNLabel>
          <dc:Bounds x="3499" y="763" width="28" height="14" />
        </bpmndi:BPMNLabel>
      </bpmndi:BPMNEdge>
      <bpmndi:BPMNEdge id="Flow_19_di" bpmnElement="Flow_19">
        <di:waypoint x="3685" y="660" />
        <di:waypoint x="3790" y="660" />
        <di:waypoint x="3790" y="755" />
      </bpmndi:BPMNEdge>
      <bpmndi:BPMNEdge id="Flow_40_di" bpmnElement="Flow_40">
        <di:waypoint x="3685" y="540" />
        <di:waypoint x="3790" y="540" />
        <di:waypoint x="3790" y="755" />
      </bpmndi:BPMNEdge>
      <bpmndi:BPMNEdge id="Flow_41_di" bpmnElement="Flow_41">
        <di:waypoint x="3685" y="900" />
        <di:waypoint x="3790" y="900" />
        <di:waypoint x="3790" y="805" />
      </bpmndi:BPMNEdge>
      <bpmndi:BPMNEdge id="Flow_21_di" bpmnElement="Flow_21">
        <di:waypoint x="3815" y="780" />
        <di:waypoint x="3870" y="780" />
        <di:waypoint x="3870" y="1180" />
        <di:waypoint x="3895" y="1180" />
      </bpmndi:BPMNEdge>
      <bpmndi:BPMNEdge id="Flow_22_di" bpmnElement="Flow_22">
        <di:waypoint x="4005" y="1180" />
        <di:waypoint x="4030" y="1180" />
        <di:waypoint x="4030" y="780" />
        <di:waypoint x="4055" y="780" />
      </bpmndi:BPMNEdge>
      <bpmndi:BPMNEdge id="Flow_42_di" bpmnElement="Flow_42">
        <di:waypoint x="4165" y="780" />
        <di:waypoint x="4215" y="780" />
      </bpmndi:BPMNEdge>
      <bpmndi:BPMNEdge id="Flow_43_di" bpmnElement="Flow_43">
        <di:waypoint x="4325" y="780" />
        <di:waypoint x="4405" y="780" />
      </bpmndi:BPMNEdge>
      <bpmndi:BPMNEdge id="Flow_44_di" bpmnElement="Flow_44">
        <di:waypoint x="4455" y="780" />
        <di:waypoint x="4535" y="780" />
      </bpmndi:BPMNEdge>
      <bpmndi:BPMNEdge id="Flow_23_di" bpmnElement="Flow_23">
        <di:waypoint x="4645" y="780" />
        <di:waypoint x="4732" y="780" />
      </bpmndi:BPMNEdge>
    </bpmndi:BPMNPlane>
  </bpmndi:BPMNDiagram>
</bpmn:definitions>$bpmn$,
 'Trả phòng',
 'Khách hoặc lễ tân yêu cầu trả phòng, buồng phòng kiểm tra phòng (nhắc nhở và leo thang lễ tân theo SLA), lễ tân tổng hợp phí, thanh toán, nhận chìa khóa và hoàn tất; mỗi phòng một case.',
 true, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP)
ON CONFLICT (id, version) DO NOTHING;

-- ================================================================ v0.1.3 Apple review demo tenant
-- App Store review signs in to the staff app with one Owner account, apple.stayflow@gmail.com, whose OTP is the fixed
-- account code of PR #163 (AUTHENTICATION_OTP_ACCOUNT_*). The Owner holds every active permission on its own hotel
-- only, so the reviewer can open the main screens without touching any customer hotel. Production needs it and
-- migrations are production's only data path, hence a seed here (the one exception ARCHITECTURE.md names);
-- development and test databases receive it like every other row of the chain.
--   Owner     stayflow-demo-owner, the only login: a PBKDF2 hash (Spring Security 5.8 defaults, no pepper) of the
--             development seed password, which the review notes quote. The OTP code lives only in the deployment env.
--   Hotel     stayflow-demo-hotel "StayFlow Demo Hotel" (code STAYFLOWDEMO), native StayFlow PMS, Asia/Ho_Chi_Minh, managed
--             by no Agency. Like a hotel created through the API it has the four default room statuses and the three
--             default channels. Business policies keep their code defaults except the e-invoice seller: a fictional
--             company (MST with the unassigned 99 prefix), no provider, invoices drafted by hand (MANUAL_DRAFT).
--   Catalog   one floor; rooms 101-103 Deluxe (DOUBLE) and 104-105 Superior (SINGLE), each type with a rate, all
--             READY; one supplier and two goods items.
--   Staff     a manager, a receptionist and a housekeeper with their role template grants (INITIALIZE_ACCESS by the
--             Owner). The API always stores a credential with a staff account, so each has one, but its PBKDF2 value
--             is random bytes drawn here: no password matches it and nobody knows one. A reset needs an OTP mailed to
--             a demo.diid.vn address, which has no mailbox, so no staff login is usable.
--   Activity  all yesterday (hotel time), each row in the end state the runtime leaves it in, so no job picks it up:
--             - two internal tasks the receptionist raised; no housekeeper was on duty, so the default SLA reminded
--               (5 min) and escalated them to reception (10 min), with nobody on duty to notify;
--             - two staff messages in the "Lễ tân" channel, which nobody follows yet (no notification);
--             - one Owner cash-book line, an electricity bill paid by bank transfer (non-cash, so no cash shift);
--             - one posted goods receipt PN<YY>-0001 (paid, no payable) with its stock movements and stock.
-- Left out: bookings, stays and guests. Every booking has a named booker and every stay its occupants, and names and
-- documents are only stored sealed (AES-GCM) with the runtime's guest data key, which SQL cannot produce; nameless
-- guests would not be what the API writes. No staff work shift or session either, and no diflow_outbox row: none of
-- the activity above belongs to a captured process.
-- Times are hotel-local and relative to the run. The block runs once: when the demo Owner or hotel exists it inserts
-- nothing, so a rerun never recreates what the reviewer changed or deleted. A taken Owner email, hotel code or demo
-- staff email skips the whole tenant with a notice instead of failing the upgrade. Every insert still skips existing
-- rows.
DO $demo$
DECLARE
    v_today date := (CURRENT_TIMESTAMP AT TIME ZONE 'Asia/Ho_Chi_Minh')::date;
    v_yesterday date := (CURRENT_TIMESTAMP AT TIME ZONE 'Asia/Ho_Chi_Minh')::date - 1;
    v_setup timestamptz := ((CURRENT_TIMESTAMP AT TIME ZONE 'Asia/Ho_Chi_Minh')::date - 14 + time '09:00')
        AT TIME ZONE 'Asia/Ho_Chi_Minh';
    v_received timestamptz;
    v_posted timestamptz;
    v_paid timestamptz;
    v_task_shower timestamptz;
    v_task_towels timestamptz;
    v_setup_year text;
    v_receipt text;
BEGIN
    IF EXISTS (SELECT 1 FROM accommodation_owner WHERE id = 'stayflow-demo-owner')
        OR EXISTS (SELECT 1 FROM accommodations WHERE id = 'stayflow-demo-hotel') THEN
        RETURN;
    END IF;
    IF EXISTS (SELECT 1 FROM accommodation_owner WHERE lower(btrim(email)) = 'apple.stayflow@gmail.com')
        OR EXISTS (SELECT 1 FROM accommodations WHERE code = 'STAYFLOWDEMO')
        OR EXISTS (SELECT 1 FROM accommodation_staffs WHERE lower(btrim(email)) LIKE '%@demo.diid.vn') THEN
        RAISE NOTICE 'Apple review demo tenant skipped: its Owner email, hotel code or a staff email is already taken';
        RETURN;
    END IF;

    v_received := (v_yesterday + time '09:00') AT TIME ZONE 'Asia/Ho_Chi_Minh';
    v_posted := v_received + interval '5 minutes';
    v_paid := (v_yesterday + time '10:15') AT TIME ZONE 'Asia/Ho_Chi_Minh';
    v_task_shower := (v_yesterday + time '15:30') AT TIME ZONE 'Asia/Ho_Chi_Minh';
    v_task_towels := (v_yesterday + time '16:10') AT TIME ZONE 'Asia/Ho_Chi_Minh';
    v_setup_year := to_char(v_today - 14, 'YY');
    v_receipt := 'PN' || to_char(v_yesterday, 'YY') || '-0001';

    INSERT INTO accommodation_owner(id, email, password_hash, name, phone, is_active, created_at, updated_at)
    VALUES ('stayflow-demo-owner', 'apple.stayflow@gmail.com',
            'bc68502c2b66795099fa29987230dfc24ef5d3a368123abcc8b06d414a5f1dd23ba70ed54356b818ecf496c76806d9d3',
            'StayFlow Demo', '0906318452', true, v_setup, v_setup)
    ON CONFLICT DO NOTHING;
    INSERT INTO accommodations(id, agency_id, owner_id, name, code, type, address, hotline, email, status, time_zone,
                               pms_profile_id, created_at, updated_at)
    VALUES ('stayflow-demo-hotel', NULL, 'stayflow-demo-owner', 'StayFlow Demo Hotel', 'STAYFLOWDEMO', 'hotel',
            '27 Trần Phú, P. Hải Châu, TP. Đà Nẵng', '02363888027', 'datphong@demo.diid.vn', 'active',
            'Asia/Ho_Chi_Minh', 'StayFlow', v_setup, v_setup)
    ON CONFLICT DO NOTHING;
    INSERT INTO room_statuses(id, accommodation_id, code, name, description, sort_order, is_active, created_at,
                              updated_at)
    VALUES ('stayflow-demo-status-ready', 'stayflow-demo-hotel', 'READY', 'Sẵn sàng', NULL, 0, true, v_setup, v_setup),
           ('stayflow-demo-status-occupied', 'stayflow-demo-hotel', 'OCCUPIED', 'Đang ở', NULL, 1, true, v_setup, v_setup),
           ('stayflow-demo-status-dirty', 'stayflow-demo-hotel', 'DIRTY', 'Chưa dọn', NULL, 2, true, v_setup, v_setup),
           ('stayflow-demo-status-maintenance', 'stayflow-demo-hotel', 'MAINTENANCE', 'Bảo trì', NULL, 3, true, v_setup,
            v_setup)
    ON CONFLICT DO NOTHING;
    INSERT INTO communication_channels(id, accommodation_id, request_id, name, description, sort_order, is_active,
                                       is_voice_open, created_by_staff_id, created_at, updated_at)
    VALUES ('stayflow-demo-channel-desk', 'stayflow-demo-hotel', NULL, 'Lễ tân', 'Trao đổi ca giữa lễ tân và quản lý', 1,
            true, false, NULL, v_setup, v_setup),
           ('stayflow-demo-channel-housekeeping', 'stayflow-demo-hotel', NULL, 'Buồng phòng',
            'Phòng cần dọn, đồ dùng và sự cố trong phòng', 2, true, false, NULL, v_setup, v_setup),
           ('stayflow-demo-channel-hotel', 'stayflow-demo-hotel', NULL, 'Toàn khách sạn', 'Thông báo chung của khách sạn',
            3, true, false, NULL, v_setup, v_setup)
    ON CONFLICT DO NOTHING;
    INSERT INTO business_policies(id, accommodation_id, key, value, created_at, updated_at)
    VALUES ('stayflow-demo-policy-einvoice-config', 'stayflow-demo-hotel', 'einvoice.config',
            jsonb_build_object('issueMode', 'MANUAL_DRAFT', 'provider', NULL, 'providerMode', 'SANDBOX',
                               'sellerName', 'Công ty TNHH Dịch vụ Lưu trú StayFlow Demo', 'sellerTaxCode', '9900002020',
                               'sellerAddress', '27 Trần Phú, P. Hải Châu, TP. Đà Nẵng', 'sellerPhone', '02363888027',
                               'sellerEmail', 'ketoan@demo.diid.vn', 'sellerBankAccount', '0041000327418',
                               'sellerBankName', 'Vietcombank - Chi nhánh Đà Nẵng',
                               'serial', '1C' || to_char(v_today, 'YY') || 'TDR', 'template', '1'),
            v_setup, v_setup)
    ON CONFLICT DO NOTHING;

    INSERT INTO floors(id, accommodation_id, code, name, sort_order, created_at, updated_at)
    VALUES ('stayflow-demo-floor-1', 'stayflow-demo-hotel', '1', 'Tầng 1', 1, v_setup, v_setup)
    ON CONFLICT DO NOTHING;
    INSERT INTO room_types(id, accommodation_id, code, name, standard_adult, standard_children, max_adult,
                           max_children, created_at, updated_at)
    VALUES ('stayflow-demo-type-double', 'stayflow-demo-hotel', 'DOUBLE', 'Deluxe giường đôi', 2, 0, 2, 1, v_setup,
            v_setup),
           ('stayflow-demo-type-single', 'stayflow-demo-hotel', 'SINGLE', 'Superior giường đơn', 1, 0, 1, 0, v_setup,
            v_setup)
    ON CONFLICT DO NOTHING;
    INSERT INTO room_type_rates(id, accommodation_id, room_type_id, price_day, price_first_hour, price_extra_hour,
                                price_overnight, created_at, updated_at)
    VALUES ('stayflow-demo-rate-double', 'stayflow-demo-hotel', 'stayflow-demo-type-double', 600000, 120000, 50000, 350000,
            v_setup, v_setup),
           ('stayflow-demo-rate-single', 'stayflow-demo-hotel', 'stayflow-demo-type-single', 450000, 100000, 40000, 280000,
            v_setup, v_setup)
    ON CONFLICT DO NOTHING;
    INSERT INTO rooms(id, accommodation_id, code, room_type_id, floor_id, room_status_id, created_at, updated_at)
    SELECT 'stayflow-demo-room-' || room.code, 'stayflow-demo-hotel', room.code,
           CASE WHEN room.code IN ('101', '102', '103') THEN 'stayflow-demo-type-double' ELSE 'stayflow-demo-type-single' END,
           'stayflow-demo-floor-1', 'stayflow-demo-status-ready', v_setup, v_setup
    FROM (VALUES ('101'), ('102'), ('103'), ('104'), ('105')) AS room(code)
    ON CONFLICT DO NOTHING;

    CREATE TEMP TABLE stayflow_demo_staff ON COMMIT DROP AS
    SELECT * FROM (VALUES
        ('stayflow-demo-manager', 'trang.tran@demo.diid.vn', 'Trần Thu Trang', '0905163742', 'manager'),
        ('stayflow-demo-receptionist', 'khoa.nguyen@demo.diid.vn', 'Nguyễn Minh Khoa', '0935286147', 'receptionist'),
        ('stayflow-demo-housekeeper', 'hong.le@demo.diid.vn', 'Lê Thị Hồng', '0773459128', 'housekeeper')
    ) AS staff(id, email, name, phone, role_code);
    INSERT INTO accommodation_staffs(id, accommodation_id, email, name, phone, is_active, created_at, updated_at)
    SELECT s.id, 'stayflow-demo-hotel', s.email, s.name, s.phone, true, v_setup, v_setup FROM stayflow_demo_staff s
    ON CONFLICT DO NOTHING;
    INSERT INTO auth_staff_credentials(staff_id, accommodation_id, password_hash, created_at, updated_at)
    SELECT s.id, 'stayflow-demo-hotel',
           replace(gen_random_uuid()::text, '-', '')
               || encode(sha256(convert_to(gen_random_uuid()::text || gen_random_uuid()::text, 'UTF8')), 'hex'),
           v_setup, v_setup
    FROM stayflow_demo_staff s
    ON CONFLICT DO NOTHING;
    INSERT INTO authorization_staff_access(staff_id, accommodation_id, revision, created_at, updated_at)
    SELECT s.id, 'stayflow-demo-hotel', 1, v_setup, v_setup FROM stayflow_demo_staff s
    ON CONFLICT DO NOTHING;
    INSERT INTO authorization_staff_roles(staff_id, accommodation_id, role_code)
    SELECT s.id, 'stayflow-demo-hotel', s.role_code FROM stayflow_demo_staff s
    ON CONFLICT DO NOTHING;
    INSERT INTO authorization_staff_permissions(staff_id, accommodation_id, permission_code)
    SELECT s.id, 'stayflow-demo-hotel', t.permission_code
    FROM stayflow_demo_staff s JOIN authorization_role_template_permissions t ON t.role_code = s.role_code
    ON CONFLICT DO NOTHING;
    INSERT INTO authorization_changes(id, accommodation_id, target_staff_id, actor_type, actor_id, action, before_state,
                                      after_state, revision, occurred_at)
    SELECT s.id || '-initial-access', 'stayflow-demo-hotel', s.id, 'OWNER', 'stayflow-demo-owner', 'INITIALIZE_ACCESS',
           '{"role_codes":[],"permission_codes":[],"delegatable_permission_codes":[]}'::jsonb,
           jsonb_build_object('role_codes', jsonb_build_array(s.role_code),
                              'permission_codes',
                              coalesce((SELECT jsonb_agg(p.permission_code ORDER BY p.permission_code)
                                        FROM authorization_staff_permissions p WHERE p.staff_id = s.id), '[]'::jsonb),
                              'delegatable_permission_codes', '[]'::jsonb),
           1, v_setup
    FROM stayflow_demo_staff s
    ON CONFLICT DO NOTHING;

    -- Inventory: the catalog, then the receipt the Owner drafted and posted; the items carry the posted stock.
    INSERT INTO suppliers(id, accommodation_id, code, name, phone, email, tax_code, address, note, is_active,
                          created_at, updated_at)
    VALUES ('stayflow-demo-supplier', 'stayflow-demo-hotel', 'NCC' || v_setup_year || '-0001',
            'Công ty TNHH Thương mại Đồ uống Sơn Trà', '02363900271', 'donhang@sontra.diid.vn', '9900002013',
            '45 Ngô Quyền, P. Sơn Trà, TP. Đà Nẵng', NULL, true, v_setup, v_setup)
    ON CONFLICT DO NOTHING;
    INSERT INTO catalog_items(id, accommodation_id, code, name, type, item_group, unit, price, has_vat, stock,
                              low_threshold, is_active, created_at, updated_at)
    VALUES ('stayflow-demo-item-water', 'stayflow-demo-hotel', 'MH' || v_setup_year || '-0001', 'Nước suối Aquafina 500ml',
            'GOODS', 'FNB', 'Chai', 12500, true, 48, 10, true, v_setup, v_posted),
           ('stayflow-demo-item-coke', 'stayflow-demo-hotel', 'MH' || v_setup_year || '-0002', 'Coca-Cola lon 320ml',
            'GOODS', 'FNB', 'Lon', 25000, true, 24, 6, true, v_setup, v_posted)
    ON CONFLICT DO NOTHING;
    INSERT INTO inventory_documents(id, accommodation_id, code, type, status, supplier_id, document_date, create_ap,
                                    due_date, total, note, void_reason, posted_at, voided_at, created_by_actor_type,
                                    created_by_actor_id, posted_by_actor_type, posted_by_actor_id,
                                    voided_by_actor_type, voided_by_actor_id, created_at, updated_at, store)
    VALUES ('stayflow-demo-receipt', 'stayflow-demo-hotel', v_receipt, 'IN', 'POSTED', 'stayflow-demo-supplier', v_yesterday,
            false, NULL, 468000, 'Nhập nước uống cho quầy lễ tân', NULL, v_posted, NULL, 'OWNER', 'stayflow-demo-owner',
            'OWNER', 'stayflow-demo-owner', NULL, NULL, v_received, v_posted, 'FRONT')
    ON CONFLICT DO NOTHING;
    INSERT INTO inventory_document_lines(id, accommodation_id, document_id, item_id, internal_item_id, qty, unit_cost,
                                         line_total, created_at)
    VALUES ('stayflow-demo-receipt-water', 'stayflow-demo-hotel', 'stayflow-demo-receipt', 'stayflow-demo-item-water', NULL, 48,
            5000, 240000, v_received),
           ('stayflow-demo-receipt-coke', 'stayflow-demo-hotel', 'stayflow-demo-receipt', 'stayflow-demo-item-coke', NULL, 24,
            9500, 228000, v_received)
    ON CONFLICT DO NOTHING;
    INSERT INTO inventory_movements(id, accommodation_id, item_id, internal_item_id, source, source_id, qty_delta,
                                    stock_before, stock_after, unit_cost, note, created_at)
    VALUES ('stayflow-demo-movement-water', 'stayflow-demo-hotel', 'stayflow-demo-item-water', NULL, 'DOCUMENT',
            'stayflow-demo-receipt', 48, 0, 48, 5000, v_receipt, v_posted),
           ('stayflow-demo-movement-coke', 'stayflow-demo-hotel', 'stayflow-demo-item-coke', NULL, 'DOCUMENT',
            'stayflow-demo-receipt', 24, 0, 24, 9500, v_receipt, v_posted)
    ON CONFLICT DO NOTHING;

    -- Cash book: the request fingerprint is the one the API stores for this body (FinanceBoundary.fingerprint).
    INSERT INTO cash_entries(id, accommodation_id, cash_shift_id, business_date, direction, group_code, amount, method,
                             ref_type, ref_id, note, status, void_reason, voided_at, voided_by_actor_type,
                             voided_by_actor_id, void_of_id, idempotency_key, request_fingerprint,
                             created_by_actor_type, created_by_actor_id, created_at, updated_at)
    VALUES ('stayflow-demo-cash-electricity', 'stayflow-demo-hotel', NULL, v_yesterday, 'OUT', 'UTILITY', 1850000,
            'BANK_TRANSFER', NULL, NULL, 'Thanh toán tiền điện', 'POSTED', NULL, NULL, NULL, NULL, NULL,
            'stayflow-demo-cash-electricity',
            encode(sha256(convert_to('v:OUT', 'UTF8') || '\x00'::bytea || convert_to('v:UTILITY', 'UTF8')
                          || '\x00'::bytea || convert_to('v:1850000', 'UTF8') || '\x00'::bytea
                          || convert_to('v:BANK_TRANSFER', 'UTF8') || '\x00'::bytea
                          || convert_to('v:Thanh toán tiền điện', 'UTF8') || '\x00'::bytea
                          || convert_to('null', 'UTF8')), 'hex'),
            'OWNER', 'stayflow-demo-owner', v_paid, v_paid)
    ON CONFLICT DO NOTHING;

    -- Tasks: created, reminded after 5 minutes and escalated after 10 (the default task SLA), as the deadline job
    -- leaves a broadcast task nobody claimed.
    INSERT INTO requests(id, accommodation_id, room_id, reservation_id, category, content, status, created_by_staff_id,
                         origin, owner_staff_id, reminded_at, escalated_at, process_id, process_version, case_id,
                         created_at, updated_at)
    VALUES ('stayflow-demo-task-shower', 'stayflow-demo-hotel', 'stayflow-demo-room-102', NULL, 'maintenance',
            'Vòi sen phòng 102 bị rỉ nước, nhờ kiểm tra và thay gioăng.', 'escalated_to_reception',
            'stayflow-demo-receptionist', 'manual', NULL, v_task_shower + interval '5 minutes',
            v_task_shower + interval '10 minutes', NULL, NULL, NULL, v_task_shower,
            v_task_shower + interval '10 minutes'),
           ('stayflow-demo-task-towels', 'stayflow-demo-hotel', 'stayflow-demo-room-104', NULL, 'supplies',
            'Bổ sung khăn tắm và nước suối cho phòng 104.', 'escalated_to_reception', 'stayflow-demo-receptionist',
            'manual', NULL, v_task_towels + interval '5 minutes', v_task_towels + interval '10 minutes', NULL, NULL,
            NULL, v_task_towels, v_task_towels + interval '10 minutes')
    ON CONFLICT DO NOTHING;
    INSERT INTO request_activities(id, accommodation_id, request_id, actor_staff_id, actor_reservation_id, action,
                                   details, occurred_at)
    SELECT task.id || '-' || step.action, 'stayflow-demo-hotel', task.id,
           CASE WHEN step.action = 'created' THEN 'stayflow-demo-receptionist' END, NULL, step.action, '{}'::jsonb,
           task.raised_at + step.delay
    FROM (VALUES ('stayflow-demo-task-shower', v_task_shower), ('stayflow-demo-task-towels', v_task_towels))
             AS task(id, raised_at)
    CROSS JOIN (VALUES ('created', interval '0 minutes'), ('reminded', interval '5 minutes'),
                       ('escalated', interval '10 minutes')) AS step(action, delay)
    ON CONFLICT DO NOTHING;

    -- Chat: the payload hash is the API's send fingerprint of a text-only message (4-byte length, then the body).
    INSERT INTO communication_messages(id, accommodation_id, channel_id, sender_staff_id, sender_reservation_id, body,
                                       client_message_id, original_payload_hash, created_at, updated_at)
    SELECT message.id, 'stayflow-demo-hotel', 'stayflow-demo-channel-desk', message.sender, NULL, message.body, message.id,
           encode(sha256(int4send(octet_length(convert_to(message.body, 'UTF8'))) || convert_to(message.body, 'UTF8')),
                  'hex'),
           message.sent_at, message.sent_at
    FROM (VALUES
        ('stayflow-demo-message-1', 'stayflow-demo-manager',
         'Sáng nay kiểm tra phòng thấy vòi sen phòng 102 bị rỉ nước, em tạo việc cho buồng phòng xử lý giúp chị nhé.',
         v_task_shower - interval '10 minutes'),
        ('stayflow-demo-message-2', 'stayflow-demo-receptionist', 'Dạ em đã tạo việc bảo trì cho phòng 102 rồi ạ.',
         v_task_shower + interval '1 minute')
    ) AS message(id, sender, body, sent_at)
    ON CONFLICT DO NOTHING;
END
$demo$;
