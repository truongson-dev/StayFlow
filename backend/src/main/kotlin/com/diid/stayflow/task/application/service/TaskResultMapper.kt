package com.diid.stayflow.task.application.service

import com.diid.stayflow.task.application.result.TaskActivityResult
import com.diid.stayflow.task.application.result.TaskAttachmentResult
import com.diid.stayflow.task.application.result.TaskResult
import com.diid.stayflow.task.domain.model.Task
import com.diid.stayflow.task.domain.model.TaskActivity
import com.diid.stayflow.task.domain.model.TaskAttachment

internal fun Task.result(facts: TaskClaimFacts) = result(canClaim = facts.canClaim(this))

internal fun Task.result(canClaim: Boolean) =
    TaskResult(
        id,
        accommodationId,
        roomId,
        reservationId,
        category.code,
        content,
        status.code,
        createdByStaffId,
        origin,
        ownerStaffId,
        createdAt,
        updatedAt,
        processingStartedAt = processing?.startedAt,
        processingReminderAt = processing?.reminderAt,
        processingDeadlineAt = processing?.deadlineAt,
        processingRemindedAt = processing?.remindedAt,
        processingEscalatedAt = processing?.escalatedAt,
        waitingSlaAnchor = waitingSlaAnchor,
        deferredUntil = deferral?.until,
        stayoverHousekeeping = stayoverHousekeeping,
        canClaim = canClaim,
    )

internal fun TaskAttachment.result() = TaskAttachmentResult(id, purpose, filename, mediaType, sizeBytes, uploadedAt)

internal fun TaskActivity.result() =
    TaskActivityResult(id, staffId, reservationId, action, details, occurredAt, routingReason?.code, routingThresholdMinutes)

/**
 * What a guest reads of their own request (REQ-01): its state and times, never which staff member created, holds or
 * last edited it, nor the name staff file it under. Built field by field so a new staff field stays hidden by default.
 */
internal fun TaskResult.forGuest() =
    TaskResult(
        id,
        accommodationId,
        roomId,
        reservationId,
        category,
        content,
        status,
        null,
        origin,
        null,
        createdAt,
        updatedAt,
        canClaim = false,
    )

/**
 * A guest reads which steps their request took and when. Who took them and why stay internal: hand-over and withdrawal
 * reasons, completion notes and room ids live in the details, staff ids in the actor.
 */
internal fun TaskActivityResult.forGuest() = TaskActivityResult(id, null, actorReservationId, action, emptyMap(), occurredAt)
