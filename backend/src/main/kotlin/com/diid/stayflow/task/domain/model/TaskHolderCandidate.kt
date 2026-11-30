package com.diid.stayflow.task.domain.model

/** A task a staff member holds; the shift-end sweep pages these with the same hotel-and-id cursor as deadlines. */
data class TaskHolderCandidate(
    val accommodationId: String,
    val taskId: String,
    val ownerStaffId: String,
) {
    val cursor get() = TaskDeadlineCursor(accommodationId, taskId)
}
