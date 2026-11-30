package com.diid.stayflow.notification.application.service

import com.diid.stayflow.notification.application.command.EnqueueSubscriptionExpiringNotificationCommand
import com.diid.stayflow.notification.application.port.inbound.EnqueueSubscriptionExpiringNotificationUseCase
import com.diid.stayflow.notification.application.port.outbound.NotificationUnitOfWork
import com.diid.stayflow.notification.application.port.outbound.NotificationUpdates
import com.diid.stayflow.notification.application.port.outbound.PushWakeup
import com.diid.stayflow.notification.domain.model.Notification
import com.diid.stayflow.notification.domain.model.NotificationAudience
import com.diid.stayflow.notification.domain.model.NotificationRecipient
import com.diid.stayflow.notification.domain.port.outbound.PushRepositories
import java.time.Clock
import java.util.UUID

class EnqueueSubscriptionExpiringNotificationService(
    private val repositories: PushRepositories,
    private val work: NotificationUnitOfWork,
    private val wakeup: PushWakeup,
    private val clock: Clock,
    private val boundary: NotificationBoundary,
    private val updates: NotificationUpdates,
) : EnqueueSubscriptionExpiringNotificationUseCase {
    override fun execute(command: EnqueueSubscriptionExpiringNotificationCommand) =
        boundary.execute {
            work.execute {
                val recipient = NotificationRecipient(NotificationAudience.OWNER, command.ownerId)
                repositories.of(NotificationAudience.OWNER).enqueue(
                    Notification.enqueue(
                        UUID.randomUUID().toString(),
                        command.accommodationId,
                        null,
                        command.ownerId,
                        command.eventId,
                        Notification.SUBSCRIPTION_EXPIRING,
                        command.title.take(200),
                        command.body.take(1000),
                        command.expiresAt,
                        clock.instant(),
                        audience = NotificationAudience.OWNER,
                        params = command.params,
                    ),
                )
                updates.changed(command.accommodationId, recipient)
                wakeup.afterCommit()
            }
        }
}
