package com.diid.stayflow.analytic.domain.model

/**
 * BPMN identifiers of the seeded guest service request definition; they must match its bpmn_processes XML. The flow
 * ids are version 1's: [WALKED_FROM_VERSION] and later cases are walked through their process graph and need none.
 */
object GuestServiceRequestProcess {
    const val ID = "Process_GuestServiceRequest"

    /**
     * The first version whose cases a [ProcessTokenWalker] moves, as the guest's screens and StayFlow report steps; the
     * cases of version 1 are drawn whole by [GuestServiceRequestCase] and keep recording as they always did.
     */
    const val WALKED_FROM_VERSION = 2

    /** Added by version 2: where the start event and "Quay lại" lead back into the beginning of the request. */
    const val REQUEST_ENTRY = "Gateway_RequestEntry"

    const val START_SERVICE_NEEDED = "StartEvent_ServiceNeeded"
    const val BEGIN_REQUEST = "Task_BeginRequest"
    const val INPUT_METHOD = "Gateway_InputMethod"
    const val TYPE_TEXT_REQUEST = "Task_TypeTextRequest"
    const val MERGE_REQUEST_INPUT = "Gateway_MergeRequestInput"
    const val LOCATE_ROOM_AND_FILTER_STAFF = "Task_LocateRoomAndFilterStaff"
    const val BROADCAST_REQUEST = "Task_BroadcastRequest"
    const val AWAIT_FIRST_CLAIM = "Gateway_AwaitFirstClaim"
    const val TASK_CLAIMED = "Event_TaskClaimed"
    const val REMINDER_DUE = "Timer_ReminderDue"
    const val SEND_REMINDER = "Task_SendReminder"
    const val AWAIT_SECOND_CLAIM = "Gateway_AwaitSecondClaim"
    const val ESCALATION_DUE = "Timer_EscalationDue"
    const val RECEPTION_ASSIGN_STAFF = "Task_ReceptionAssignStaff"
    const val PERFORM_SERVICE = "Task_PerformService"
    const val NOTIFY_GUEST_COMPLETION = "Task_NotifyGuestCompletion"
    const val END_REQUEST_COMPLETED = "EndEvent_RequestCompleted"

    const val FLOW_START_TO_BEGIN = "Flow_1"
    const val FLOW_BEGIN_TO_INPUT_METHOD = "Flow_2"
    const val FLOW_INPUT_METHOD_TO_TEXT = "Flow_4"
    const val FLOW_TEXT_TO_MERGE = "Flow_6"
    const val FLOW_MERGE_TO_LOCATE = "Flow_7"
    const val FLOW_LOCATE_TO_BROADCAST = "Flow_8"
    const val FLOW_BROADCAST_TO_FIRST_CLAIM = "Flow_9"
    const val FLOW_FIRST_CLAIM_TO_CLAIMED = "Flow_10"
    const val FLOW_FIRST_CLAIM_TO_REMINDER = "Flow_11"
    const val FLOW_CLAIMED_TO_PERFORM = "Flow_12"
    const val FLOW_REMINDER_TO_SEND = "Flow_13"
    const val FLOW_SEND_TO_SECOND_CLAIM = "Flow_14"
    const val FLOW_SECOND_CLAIM_TO_CLAIMED = "Flow_15"
    const val FLOW_SECOND_CLAIM_TO_ESCALATION = "Flow_16"
    const val FLOW_ASSIGN_TO_PERFORM = "Flow_17"
    const val FLOW_ESCALATION_TO_ASSIGN = "Flow_18"
    const val FLOW_PERFORM_TO_NOTIFY = "Flow_23"
    const val FLOW_NOTIFY_TO_END = "Flow_24"
}
