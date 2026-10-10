package com.diid.stayflow.task.adapter.outbound.persistence

import com.diid.stayflow.task.adapter.outbound.persistence.entity.TaskActivityJpaEntity
import com.diid.stayflow.task.adapter.outbound.persistence.entity.TaskAttachmentJpaEntity
import com.diid.stayflow.task.adapter.outbound.persistence.entity.TaskJpaEntity
import com.diid.stayflow.task.domain.model.Task
import com.diid.stayflow.task.domain.model.TaskActivity
import com.diid.stayflow.task.domain.model.TaskAttachment
import com.diid.stayflow.task.domain.model.TaskCaseKind
import com.diid.stayflow.task.domain.model.TaskCategory
import com.diid.stayflow.task.domain.model.TaskDeferral
import com.diid.stayflow.task.domain.model.TaskProcessLink
import com.diid.stayflow.task.domain.model.TaskProcessingClock
import com.diid.stayflow.task.domain.model.TaskRoutingReason
import com.diid.stayflow.task.domain.model.TaskStatus

internal fun TaskJpaEntity.domain() =
    Task.rehydrate(
        id,
        accommodationId,
        roomId,
        reservationId,
        TaskCategory.parse(category),
        content,
        TaskStatus.parse(status),
        createdByStaffId,
        origin,
        ownerStaffId,
        createdAt,
        updatedAt,
        remindedAt,
        escalatedAt,
        if (caseKind == null && caseId == null) {
            null
        } else {
            TaskProcessLink(TaskCaseKind.parse(caseKind.orEmpty()), caseId.orEmpty())
        },
        roomStatusGeneration,
        processingStartedAt?.let {
            TaskProcessingClock(
                it,
                requireNotNull(processingReminderAt),
                requireNotNull(processingDeadlineAt),
                processingRemindedAt,
                processingEscalatedAt,
            )
        },
        waitingPauseMillis,
        deferredAt?.let { TaskDeferral(it, requireNotNull(deferredUntil)) },
        inspectionForTaskId,
    )

internal fun Task.entity() =
    TaskJpaEntity(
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
        remindedAt,
        escalatedAt,
        processLink?.kind?.code,
        processLink?.caseId,
        roomStatusGeneration,
        processing?.startedAt,
        processing?.reminderAt,
        processing?.deadlineAt,
        processing?.remindedAt,
        processing?.escalatedAt,
        waitingPauseMillis,
        deferral?.startedAt,
        deferral?.until,
        inspectionForTaskId,
    )

internal fun TaskAttachmentJpaEntity.domain() =
    TaskAttachment(id, accommodationId, taskId, staffId, reservationId, purpose, filename, mediaType, sizeBytes, storageKey, uploadedAt)

internal fun TaskAttachment.entity() =
    TaskAttachmentJpaEntity(
        id,
        accommodationId,
        taskId,
        staffId,
        reservationId,
        purpose,
        filename,
        mediaType,
        sizeBytes,
        storageKey,
        uploadedAt,
    )

internal fun TaskActivityJpaEntity.domain() =
    TaskActivity(
        id,
        accommodationId,
        taskId,
        staffId,
        reservationId,
        action,
        details,
        occurredAt,
        routingReason?.let { code -> TaskRoutingReason.entries.single { it.code == code } },
        routingThresholdMinutes,
    )

internal fun TaskActivity.entity() =
    TaskActivityJpaEntity(
        id,
        accommodationId,
        taskId,
        staffId,
        reservationId,
        action,
        details,
        occurredAt,
        routingReason?.code,
        routingThresholdMinutes,
    )
