package com.diid.stayflow.notification.application.service

import com.diid.stayflow.notification.application.command.EnqueueChannelMessageNotificationCommand
import com.diid.stayflow.notification.application.port.inbound.EnqueueChannelMessageNotificationUseCase
import com.diid.stayflow.notification.application.port.outbound.NotificationUnitOfWork
import com.diid.stayflow.notification.application.port.outbound.NotificationUpdates
import com.diid.stayflow.notification.application.port.outbound.PushWakeup
import com.diid.stayflow.notification.domain.model.Notification
import com.diid.stayflow.notification.domain.model.NotificationRecipient
import com.diid.stayflow.notification.domain.port.outbound.PushRepository
import java.time.Clock
import java.time.Duration
import java.util.UUID

class EnqueueChannelMessageNotificationService(
    private val repository: PushRepository,
    private val work: NotificationUnitOfWork,
    private val wakeup: PushWakeup,
    private val clock: Clock,
    private val boundary: NotificationBoundary,
    private val updates: NotificationUpdates,
) : EnqueueChannelMessageNotificationUseCase {
    override fun execute(command: EnqueueChannelMessageNotificationCommand) =
        boundary.execute {
            work.execute {
                val now = clock.instant()
                command.recipientStaffIds.forEach { staffId ->
                    repository.enqueue(
                        Notification.enqueue(
                            UUID.randomUUID().toString(),
                            command.accommodationId,
                            null,
                            staffId,
                            "${command.messageId}:CHANNEL_MESSAGE",
                            "CHANNEL_MESSAGE",
                            command.senderName.take(200),
                            command.preview.take(1000),
                            now.plus(Duration.ofHours(24)),
                            now,
                            command.channelId,
                            command.messageId,
                            params = command.params,
                        ),
                    )
                    updates.changed(command.accommodationId, NotificationRecipient.staff(staffId))
                }
                if (command.recipientStaffIds.isNotEmpty()) wakeup.afterCommit()
            }
        }
}
