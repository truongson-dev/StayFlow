package com.diid.stayflow.task.application.result

import java.io.InputStream
import java.time.Instant

data class TaskResult(
    val id: String,
    val accommodationId: String,
    val roomId: String?,
    val reservationId: String?,
    val category: String,
    val content: String,
    val status: String,
    val createdByStaffId: String?,
    val origin: String,
    val ownerStaffId: String?,
    val createdAt: Instant,
    val updatedAt: Instant,
    val lastEditedAt: Instant? = null,
    val lastEditedByStaffId: String? = null,
    /** The guest of the task's stay (see `TaskGuestNames`); only staff reads carry it. */
    val guestName: String? = null,
    val processingStartedAt: Instant? = null,
    val processingReminderAt: Instant? = null,
    val processingDeadlineAt: Instant? = null,
    val processingRemindedAt: Instant? = null,
    val processingEscalatedAt: Instant? = null,
    val waitingSlaAnchor: Instant? = null,
    val deferredUntil: Instant? = null,
    val stayoverHousekeeping: Boolean = false,
    val canClaim: Boolean,
)

/**
 * How an offer of a task ended, for staff it was offered to who may no longer read the task itself: its state and,
 * once someone holds or finished it, who.
 */
data class TaskOfferResult(
    val id: String,
    val roomId: String?,
    val category: String,
    val content: String,
    val status: String,
    val ownerStaffId: String?,
    val ownerName: String?,
    val updatedAt: Instant,
)

data class TaskAttachmentResult(
    val id: String,
    val purpose: String,
    val filename: String?,
    val mediaType: String,
    val sizeBytes: Long,
    val uploadedAt: Instant,
)

data class TaskMediaResult(
    val attachment: TaskAttachmentResult,
    /** Opens the stored bytes anew on each call, so one download can be served as several byte ranges. */
    val content: () -> InputStream,
)

data class TaskActivityResult(
    val id: String,
    val actorStaffId: String?,
    val actorReservationId: String?,
    val action: String,
    val details: Map<String, String>,
    val occurredAt: Instant,
    val routingReason: String? = null,
    val routingThresholdMinutes: Int? = null,
)

data class TaskStaffResult(
    val id: String,
    val name: String,
)

data class TaskPage<T>(
    val items: List<T>,
    val page: Int,
    val size: Int,
    val hasNext: Boolean,
)
