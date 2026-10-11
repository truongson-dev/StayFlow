package com.diid.stayflow.notification.application.service

import com.diid.stayflow.notification.application.command.EnqueueProcessNotificationCommand
import com.diid.stayflow.notification.application.port.inbound.EnqueueProcessNotificationUseCase
import com.diid.stayflow.notification.application.port.outbound.NotificationUnitOfWork
import com.diid.stayflow.notification.application.port.outbound.NotificationUpdates
import com.diid.stayflow.notification.application.port.outbound.PushWakeup
import com.diid.stayflow.notification.domain.model.Notification
import com.diid.stayflow.notification.domain.model.NotificationAudience
import com.diid.stayflow.notification.domain.model.NotificationRecipient
import com.diid.stayflow.notification.domain.port.outbound.PushRepositories
import java.time.Clock
import java.util.UUID

class EnqueueProcessNotificationService(
    private val repositories: PushRepositories,
    private val work: NotificationUnitOfWork,
    private val wakeup: PushWakeup,
    private val clock: Clock,
    private val boundary: NotificationBoundary,
    private val updates: NotificationUpdates,
) : EnqueueProcessNotificationUseCase {
    override fun execute(command: EnqueueProcessNotificationCommand) =
        boundary.execute {
            work.execute {
                val now = clock.instant()
                val recipients =
                    command.ownerIds.map { NotificationRecipient(NotificationAudience.OWNER, it) } +
                        command.staffIds.map(NotificationRecipient::staff)
                recipients.forEach { recipient ->
                    repositories.of(recipient.audience).enqueue(
                        Notification.enqueue(
                            UUID.randomUUID().toString(),
                            command.accommodationId,
                            null,
                            recipient.id,
                            command.eventId,
                            command.kind,
                            command.title.take(200),
                            command.body.take(1000),
                            command.expiresAt,
                            now,
                            processId = command.processId,
                            audience = recipient.audience,
                            params = command.params,
                        ),
                    )
                    updates.changed(command.accommodationId, recipient)
                }
                if (recipients.isNotEmpty()) wakeup.afterCommit()
            }
        }
}
