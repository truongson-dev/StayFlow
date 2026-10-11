package com.diid.stayflow.notification.application.service

import com.diid.stayflow.notification.application.command.EnqueueDebtDueNotificationCommand
import com.diid.stayflow.notification.application.port.inbound.EnqueueDebtDueNotificationUseCase
import com.diid.stayflow.notification.application.port.outbound.NotificationUnitOfWork
import com.diid.stayflow.notification.application.port.outbound.NotificationUpdates
import com.diid.stayflow.notification.application.port.outbound.PushWakeup
import com.diid.stayflow.notification.domain.model.Notification
import com.diid.stayflow.notification.domain.model.NotificationAudience
import com.diid.stayflow.notification.domain.model.NotificationRecipient
import com.diid.stayflow.notification.domain.port.outbound.PushRepositories
import java.time.Clock
import java.util.UUID

class EnqueueDebtDueNotificationService(
    private val repositories: PushRepositories,
    private val work: NotificationUnitOfWork,
    private val wakeup: PushWakeup,
    private val clock: Clock,
    private val boundary: NotificationBoundary,
    private val updates: NotificationUpdates,
) : EnqueueDebtDueNotificationUseCase {
    override fun execute(command: EnqueueDebtDueNotificationCommand) =
        boundary.execute {
            work.execute {
                val now = clock.instant()
                val recipients =
                    setOf(NotificationRecipient(NotificationAudience.OWNER, command.ownerId)) +
                        command.staffIds.map(NotificationRecipient::staff)
                recipients.forEach { recipient ->
                    repositories.of(recipient.audience).enqueue(
                        Notification.enqueue(
                            UUID.randomUUID().toString(),
                            command.accommodationId,
                            null,
                            recipient.id,
                            command.eventId,
                            Notification.DEBT_DUE,
                            command.title.take(200),
                            command.body.take(1000),
                            command.expiresAt,
                            now,
                            audience = recipient.audience,
                            params = command.params,
                        ),
                    )
                    updates.changed(command.accommodationId, recipient)
                }
                wakeup.afterCommit()
            }
        }
}
