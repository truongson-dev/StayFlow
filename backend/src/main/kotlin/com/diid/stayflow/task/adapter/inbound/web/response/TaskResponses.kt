package com.diid.stayflow.task.adapter.inbound.web.response

import com.fasterxml.jackson.annotation.JsonInclude
import java.time.Instant

data class TaskResponse(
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

data class TaskOfferResponse(
    val id: String,
    val roomId: String?,
    val category: String,
    val content: String,
    val status: String,
    val ownerStaffId: String?,
    val ownerName: String?,
    val updatedAt: Instant,
)

data class TaskAttachmentResponse(
    val id: String,
    val purpose: String,
    val filename: String?,
    val mediaType: String,
    val sizeBytes: Long,
    val uploadedAt: Instant,
)

data class TaskActivityResponse(
    val id: String,
    val actorStaffId: String?,
    val actorReservationId: String?,
    val action: String,
    val details: Map<String, String>,
    val occurredAt: Instant,
    val routingReason: String? = null,
    val routingThresholdMinutes: Int? = null,
)

data class TaskStaffResponse(
    val id: String,
    val name: String,
)

data class TaskPageResponse<T>(
    val items: List<T>,
    val page: Int,
    val size: Int,
    val hasNext: Boolean,
)

/** Clients translate [code] with [params]; [message] is English developer text. */
@JsonInclude(JsonInclude.Include.NON_NULL)
data class TaskErrorResponse(
    val code: String,
    val message: String,
    val params: Map<String, Any>? = null,
)
