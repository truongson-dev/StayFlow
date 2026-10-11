package com.diid.stayflow.notification.application.service

import com.diid.stayflow.notification.application.command.EnqueueCheckoutRequestNotificationCommand
import com.diid.stayflow.notification.application.port.inbound.EnqueueCheckoutRequestNotificationUseCase
import com.diid.stayflow.notification.application.port.outbound.NotificationUnitOfWork
import com.diid.stayflow.notification.application.port.outbound.NotificationUpdates
import com.diid.stayflow.notification.application.port.outbound.PushWakeup
import com.diid.stayflow.notification.domain.model.Notification
import com.diid.stayflow.notification.domain.model.NotificationAudience
import com.diid.stayflow.notification.domain.model.NotificationRecipient
import com.diid.stayflow.notification.domain.port.outbound.PushRepositories
import java.time.Clock
import java.util.UUID

class EnqueueCheckoutRequestNotificationService(
    private val repositories: PushRepositories,
    private val work: NotificationUnitOfWork,
    private val wakeup: PushWakeup,
    private val clock: Clock,
    private val boundary: NotificationBoundary,
    private val updates: NotificationUpdates,
) : EnqueueCheckoutRequestNotificationUseCase {
    override fun execute(command: EnqueueCheckoutRequestNotificationCommand) =
        boundary.execute {
            work.execute {
                val now = clock.instant()
                val repository = repositories.of(NotificationAudience.STAFF)
                command.staffIds.forEach { staffId ->
                    repository.enqueue(
                        Notification.enqueue(
                            UUID.randomUUID().toString(),
                            command.accommodationId,
                            null,
                            staffId,
                            command.eventId,
                            KIND,
                            command.title.take(200),
                            command.body.take(1000),
                            command.expiresAt,
                            now,
                            params = command.params,
                        ),
                    )
                    updates.changed(command.accommodationId, NotificationRecipient.staff(staffId))
                }
                if (command.staffIds.isNotEmpty()) wakeup.afterCommit()
            }
        }

    companion object {
        const val KIND = "CHECKOUT_REQUESTED"
    }
}
