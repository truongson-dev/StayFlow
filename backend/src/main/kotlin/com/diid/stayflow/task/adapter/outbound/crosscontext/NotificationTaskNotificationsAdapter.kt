package com.diid.stayflow.task.adapter.outbound.crosscontext

import com.diid.stayflow.notification.application.command.CancelTaskNotificationsCommand
import com.diid.stayflow.notification.application.command.EnqueueStaffNotificationCommand
import com.diid.stayflow.notification.application.command.EnqueueWorkShiftEndingNotificationCommand
import com.diid.stayflow.notification.application.command.RelocateTaskNotificationsCommand
import com.diid.stayflow.notification.application.port.inbound.CancelTaskNotificationsUseCase
import com.diid.stayflow.notification.application.port.inbound.EnqueueStaffNotificationUseCase
import com.diid.stayflow.notification.application.port.inbound.EnqueueWorkShiftEndingNotificationUseCase
import com.diid.stayflow.notification.application.port.inbound.RelocateTaskNotificationsUseCase
import com.diid.stayflow.task.application.port.outbound.TaskNotifications
import java.time.Instant

class NotificationTaskNotificationsAdapter(
    private val enqueue: EnqueueStaffNotificationUseCase,
    private val cancel: CancelTaskNotificationsUseCase,
    private val shiftEnding: EnqueueWorkShiftEndingNotificationUseCase,
    private val relocate: RelocateTaskNotificationsUseCase,
) : TaskNotifications {
    override fun enqueue(
        scope: String,
        taskId: String,
        eventId: String,
        eventType: String,
        staffIds: Set<String>,
        payload: Map<String, String>,
        expiresAt: Instant,
    ) = notificationCall {
        val body = preview(payload["body"].orEmpty(), 800)
        enqueue.execute(
            EnqueueStaffNotificationCommand(
                scope,
                taskId,
                eventId,
                eventType,
                staffIds,
                payload["title"].orEmpty(),
                body,
                expiresAt,
                // The title is localized from the kind; task content is shown as written, after its room number.
                mapOf("content" to body) + listOfNotNull(payload["roomCode"]?.let { "roomCode" to it }),
            ),
        )
    }

    private fun preview(
        text: String,
        limit: Int,
    ): String {
        val result = StringBuilder()
        var bytes = 0
        for (point in text.codePoints().toArray()) {
            val part = String(Character.toChars(point))
            val size = part.toByteArray(Charsets.UTF_8).size
            if (bytes + size > limit) break
            result.append(part)
            bytes += size
        }
        return result.toString()
    }

    override fun cancel(
        scope: String,
        taskId: String,
        kinds: Set<String>,
    ) = notificationCall { cancel.execute(CancelTaskNotificationsCommand(scope, taskId, kinds)) }

    override fun finished(
        scope: String,
        taskId: String,
    ) = notificationCall { cancel.execute(CancelTaskNotificationsCommand(scope, taskId, finished = true)) }

    override fun relocated(
        scope: String,
        taskId: String,
        roomCode: String?,
    ) = notificationCall { relocate.execute(RelocateTaskNotificationsCommand(scope, taskId, roomCode)) }

    override fun shiftEnding(
        scope: String,
        staffId: String,
        eventId: String,
        endsAt: Instant,
        heldTaskCount: Int,
    ) = notificationCall {
        shiftEnding.execute(
            EnqueueWorkShiftEndingNotificationCommand(
                scope,
                eventId,
                staffId,
                "Your shift is ending soon",
                "$heldTaskCount unfinished tasks. Return them or extend your shift.",
                endsAt,
                // The text is localized from the kind; the client counts down to the end itself.
                mapOf("expectedEndAt" to endsAt.toString(), "heldTaskCount" to heldTaskCount),
            ),
        )
    }
}

internal fun <T> notificationCall(block: () -> T): T =
    try {
        block()
    } catch (failure: com.diid.stayflow.notification.application.result.NotificationOperationException) {
        throw com.diid.stayflow.task.application.result.TaskOperationException(
            failure.code,
            com.diid.stayflow.task.application.result.TaskOperationFailureKind
                .valueOf(failure.kind.name),
            failure.message ?: failure.code,
            failure.params,
        )
    }
