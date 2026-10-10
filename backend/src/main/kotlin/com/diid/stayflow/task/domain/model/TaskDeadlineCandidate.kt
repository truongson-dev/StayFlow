package com.diid.stayflow.task.domain.model

import java.time.Instant

data class TaskDeadlineCursor(
    val accommodationId: String,
    val taskId: String,
)

data class TaskDeadlineCandidate(
    val accommodationId: String,
    val taskId: String,
    val createdAt: Instant,
    val remindedAt: Instant?,
    val processing: TaskProcessingClock? = null,
    val waitingSlaAnchor: Instant = createdAt,
    val deferredUntil: Instant? = null,
) {
    val cursor get() = TaskDeadlineCursor(accommodationId, taskId)
}
