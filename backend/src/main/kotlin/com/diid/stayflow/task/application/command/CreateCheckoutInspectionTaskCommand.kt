package com.diid.stayflow.task.application.command

/**
 * [caseId] names the room's checkout process case a new inspection reports its progress into (BPMN-04); none for a task
 * that opens its own case. A returned existing inspection keeps the case it was created with.
 */
data class CreateCheckoutInspectionTaskCommand(
    val accommodationId: String,
    val roomId: String,
    val content: String,
    val reservationId: String?,
    val caseId: String? = null,
)
