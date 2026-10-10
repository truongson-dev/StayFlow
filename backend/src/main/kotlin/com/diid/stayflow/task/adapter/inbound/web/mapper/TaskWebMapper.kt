package com.diid.stayflow.task.adapter.inbound.web.mapper

import com.diid.stayflow.task.adapter.inbound.web.response.TaskActivityResponse
import com.diid.stayflow.task.adapter.inbound.web.response.TaskAttachmentResponse
import com.diid.stayflow.task.adapter.inbound.web.response.TaskOfferResponse
import com.diid.stayflow.task.adapter.inbound.web.response.TaskResponse
import com.diid.stayflow.task.application.result.TaskActivityResult
import com.diid.stayflow.task.application.result.TaskAttachmentResult
import com.diid.stayflow.task.application.result.TaskOfferResult
import com.diid.stayflow.task.application.result.TaskResult

internal fun TaskResult.response() =
    TaskResponse(
        id,
        accommodationId,
        roomId,
        reservationId,
        category,
        content,
        status,
        createdByStaffId,
        origin,
        ownerStaffId,
        createdAt,
        updatedAt,
        lastEditedAt,
        lastEditedByStaffId,
        guestName,
        processingStartedAt,
        processingReminderAt,
        processingDeadlineAt,
        processingRemindedAt,
        processingEscalatedAt,
        waitingSlaAnchor,
        deferredUntil,
        stayoverHousekeeping,
        canClaim,
    )

internal fun TaskOfferResult.response() = TaskOfferResponse(id, roomId, category, content, status, ownerStaffId, ownerName, updatedAt)

internal fun TaskAttachmentResult.response() = TaskAttachmentResponse(id, purpose, filename, mediaType, sizeBytes, uploadedAt)

internal fun TaskActivityResult.response() =
    TaskActivityResponse(id, actorStaffId, actorReservationId, action, details, occurredAt, routingReason, routingThresholdMinutes)
