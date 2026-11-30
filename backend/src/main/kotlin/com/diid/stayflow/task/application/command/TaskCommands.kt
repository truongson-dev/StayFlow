package com.diid.stayflow.task.application.command

import java.io.InputStream
import java.time.Instant

/** Guests pass the process case they started; staff never do. */
data class CreateTaskCommand(
    val accommodationId: String,
    val category: String,
    val content: String,
    val roomId: String? = null,
    val caseId: String? = null,
)

data class CreateCheckoutTaskCommand(
    val accommodationId: String,
    val roomId: String,
    val content: String,
)

/** B73: reception ([actorType], [actorId]) cancelled the checkout of the stays [reservationIds]. */
data class CancelCheckoutInspectionsCommand(
    val accommodationId: String,
    val reservationIds: Set<String>,
    val actorType: String,
    val actorId: String,
)

/** Why a stay's open tasks are withdrawn; [code] is the `withdraw` history reason. */
enum class StayTasksWithdrawal(
    val code: String,
) {
    /** The checkout of the stay was finalized: the guest left. */
    STAY_ENDED("stay_ended"),

    /** The desk reversed the stay's check-in: nobody was ever in the room. */
    CHECK_IN_REVERSED("check_in_reversed"),
}

/** B39: the stay [reservationId] moved from [fromRoomId] to [toRoomId]. */
data class MoveStayTasksCommand(
    val accommodationId: String,
    val reservationId: String,
    val fromRoomId: String,
    val toRoomId: String,
)

/**
 * The stay [reservationId] ended ([reason]): its open requests and room inspection are withdrawn. A Reverse Check In
 * (OPERA Cloud) names its clerk ([actorType], [actorId]); a checkout ends the stay without one.
 */
data class WithdrawStayTasksCommand(
    val accommodationId: String,
    val reservationId: String,
    val reason: StayTasksWithdrawal,
    val actorType: String? = null,
    val actorId: String? = null,
)

data class TaskCommand(
    val accommodationId: String,
    val taskId: String,
)

/**
 * [cashCollected] is the housekeeper's answer for a guest order paid in cash: the guest paid them, or it stays on the folio.
 * [note] is their optional remark, kept on the `complete` activity.
 */
data class CompleteTaskCommand(
    val accommodationId: String,
    val taskId: String,
    val cashCollected: Boolean? = null,
    val note: String? = null,
    val inspectionPassed: Boolean? = null,
)

/** [actorType]/[actorId] is who withdrew the request at reception (staff or owner). */
data class WithdrawTaskCommand(
    val accommodationId: String,
    val taskId: String,
    val actorType: String,
    val actorId: String,
)

/** Reception closes a guest request it will not serve; [reason] (up to 500 characters) is required. */
data class CloseGuestRequestCommand(
    val accommodationId: String,
    val taskId: String,
    val reason: String?,
)

/** [reason] is optional for the holder and required from reception. */
data class ReleaseTaskCommand(
    val accommodationId: String,
    val taskId: String,
    val reason: String? = null,
)

/** Reception hands a held task to [staffId]; [reason] is required. */
data class ReassignTaskCommand(
    val accommodationId: String,
    val taskId: String,
    val staffId: String,
    val reason: String? = null,
)

/** The holder gives back every task they still hold, typically as their shift ends. */
data class ReleaseHeldTasksCommand(
    val accommodationId: String,
    val reason: String? = null,
)

data class AssignTaskCommand(
    val accommodationId: String,
    val taskId: String,
    val staffId: String,
)

data class UploadTaskAttachmentCommand(
    val accommodationId: String,
    val taskId: String,
    val purpose: String,
    val filename: String?,
    val mediaType: String,
    val input: InputStream,
)

data class EditInternalTaskCommand(
    val accommodationId: String,
    val taskId: String,
    val content: String,
    val expectedUpdatedAt: Instant,
    val retainedAttachmentIds: Set<String>,
    val files: List<TaskEditFile>,
)

data class TaskEditFile(
    val filename: String?,
    val mediaType: String,
    val input: InputStream,
)

/** A guest wrote [preview] (message [messageId]) in the chat of request [taskId]. */
data class AlertGuestMessageCommand(
    val accommodationId: String,
    val taskId: String,
    val messageId: String,
    val preview: String,
)
