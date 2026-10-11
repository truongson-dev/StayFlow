package com.diid.stayflow.analytic.domain.model

/**
 * BPMN identifiers of the seeded check-in definition (BPMN-04); they must match its bpmn_processes XML. These are
 * version 1's. Version 2 keeps the id of every element it does not replace and adds new ones; it replaces the guest's
 * declaration tasks (the PWA tasks) and [RECEPTIONIST_INPUT_INFO] with milestones and one desk entry, and routes some
 * flows through merge gateways, so an id below names version 2 only where its element is still there.
 */
object CheckInProcess {
    const val ID = "Process_CheckIn"

    /**
     * The version the whole-case recording of a check-in draws: its flow ids are version 1's (version 2 routes some of
     * them through merge gateways), so it does not follow the active version.
     */
    const val WHOLE_CASE_VERSION = 1

    const val START_GUEST_ARRIVES = "StartEvent_GuestArrives"
    const val CLASSIFY_GUEST_FLOW = "Task_ClassifyGuestFlow"
    const val SELF_DECLARE = "Gateway_GuestSelfDeclare"
    const val GUEST_ACCESS_PWA = "Task_GuestAccessPWA"
    const val GUEST_DECLARE_INFO = "Task_GuestDeclareInfo"
    const val ADD_GUEST_MERGE = "Gateway_AddGuestMerge"
    const val ADD_GUEST = "Gateway_AddGuest"
    const val ADD_GUEST_TO_GROUP = "Task_AddGuestToGroup"
    const val CREATE_CHECK_IN_QR = "Task_CreateCheckInQR_Guest"
    const val PRESENT_CHECK_IN_QR = "Task_PresentCheckInQR"
    const val SCAN_OR_ENTER_CHECK_IN_QR = "Task_ScanOrEnterCheckInQR"
    const val RECEPTIONIST_INPUT_INFO = "Task_ReceptionistInputInfo"
    const val CHECK_IN_QR_JOIN = "Gateway_CheckInQRJoin"
    const val MATCH_GUEST_INFO = "Task_MatchGuestInfo"
    const val INFO_VALID = "Gateway_InfoValid"
    const val EDIT_GUEST_INFO = "Task_EditGuestInfo"
    const val INFO_JOIN = "Gateway_InfoJoin"
    const val CHECK_ROOM_AND_SELECT = "Task_CheckRoomAndSelect"
    const val ASSIGN_GUESTS_TO_ROOM = "Task_AssignGuestsToRoom"
    const val INPUT_AND_ASSIGN_GUESTS = "Task_InputAndAssignGuests"
    const val APPROVE_CHECK_IN = "Task_ApproveCheckIn"
    const val ACTIVATE_IN_HOUSE = "Task_ActivateInHouseAndCreateAccess"
    const val ISSUE_ACCESS_QR = "Task_IssueAccessQR"
    const val END_GUEST_GRANTED_ACCESS = "EndEvent_GuestGrantedAccess"

    const val FLOW_START_TO_CLASSIFY = "Flow_Start_To_Classify"
    const val FLOW_CLASSIFY_TO_SELF_DECLARE = "Flow_Classify_To_SelfDeclareGateway"
    const val FLOW_SELF_DECLARE_YES = "Flow_SelfDeclare_Yes_To_GuestPWA"
    const val FLOW_SELF_DECLARE_NO = "Flow_SelfDeclare_No_To_ReceptionistInput"
    const val FLOW_PWA_TO_DECLARE = "Flow_GuestPWA_To_DeclareInfo"
    const val FLOW_DECLARE_TO_ADD_GUEST_MERGE = "Flow_DeclareInfo_To_AddGuestMerge"
    const val FLOW_ADD_GUEST_MERGE_TO_ADD_GUEST = "Flow_AddGuestMerge_To_AddGuestGateway"
    const val FLOW_ADD_GUEST_YES = "Flow_AddGuest_Yes_To_AddGuestTask"
    const val FLOW_ADD_GUEST_BACK = "Flow_AddGuestTask_Back_To_AddGuestMerge"
    const val FLOW_ADD_GUEST_NO = "Flow_AddGuest_No_To_CreateQRGuest"
    const val FLOW_CREATE_QR_TO_PRESENT = "Flow_CreateQRGuest_To_PresentQR"
    const val FLOW_PRESENT_TO_SCAN = "Flow_PresentQR_To_ScanOrEnter"
    const val FLOW_SCAN_TO_JOIN = "Flow_ScanOrEnter_To_CheckInQRJoin"
    const val FLOW_RECEPTIONIST_INPUT_TO_JOIN = "Flow_ReceptionistInput_To_CheckInQRJoin"
    const val FLOW_JOIN_TO_MATCH = "Flow_CheckInQRJoin_To_MatchInfo"
    const val FLOW_MATCH_TO_VALID = "Flow_MatchInfo_To_InfoValid"
    const val FLOW_INFO_INVALID = "Flow_InfoInvalid_To_EditInfo"
    const val FLOW_INFO_VALID = "Flow_InfoValid_To_InfoJoin"
    const val FLOW_EDIT_TO_JOIN = "Flow_EditInfo_To_InfoJoin"
    const val FLOW_JOIN_TO_CHECK_ROOM = "Flow_InfoJoin_To_CheckRoom"
    const val FLOW_CHECK_ROOM_TO_ASSIGN = "Flow_CheckRoom_To_AssignGuests"
    const val FLOW_ASSIGN_TO_APPROVE = "Flow_AssignGuests_To_Approve"
    const val FLOW_APPROVE_TO_ACTIVATE = "Flow_Approve_To_Activate"
    const val FLOW_ACTIVATE_TO_ISSUE = "Flow_Activate_To_IssueAccessQR"
    const val FLOW_ISSUE_TO_END = "Flow_IssueAccessQR_To_EndAccess"
}
