package com.diid.stayflow.notification.application.service

import com.diid.stayflow.notification.application.command.EnqueueOwnerTicketNotificationCommand
import com.diid.stayflow.notification.application.port.inbound.EnqueueOwnerTicketNotificationUseCase
import com.diid.stayflow.notification.application.port.outbound.NotificationUnitOfWork
import com.diid.stayflow.notification.application.port.outbound.NotificationUpdates
import com.diid.stayflow.notification.domain.model.Notification
import com.diid.stayflow.notification.domain.model.NotificationAudience
import com.diid.stayflow.notification.domain.model.NotificationRecipient
import com.diid.stayflow.notification.domain.port.outbound.PushRepositories
import java.time.Clock
import java.time.Duration
import java.util.UUID

/** Puts a Support ticket notice in the Owner's console inbox. It is never pushed, so nothing wakes the push dispatcher. */
class EnqueueOwnerTicketNotificationService(
    private val repositories: PushRepositories,
    private val work: NotificationUnitOfWork,
    private val clock: Clock,
    private val boundary: NotificationBoundary,
    private val updates: NotificationUpdates,
) : EnqueueOwnerTicketNotificationUseCase {
    override fun execute(command: EnqueueOwnerTicketNotificationCommand) =
        boundary.execute {
            work.execute {
                val now = clock.instant()
                repositories.of(NotificationAudience.OWNER).enqueue(
                    Notification.enqueue(
                        UUID.randomUUID().toString(),
                        command.accommodationId,
                        null,
                        command.ownerId,
                        command.eventId,
                        command.kind,
                        command.title.take(200),
                        command.body.take(1000),
                        now.plus(RETENTION),
                        now,
                        audience = NotificationAudience.OWNER,
                        params = command.params,
                        ticketId = command.ticketId,
                    ),
                )
                updates.changed(command.accommodationId, NotificationRecipient(NotificationAudience.OWNER, command.ownerId))
            }
        }

    private companion object {
        /** Bounds the inbox row like every other notice; a ticket notice has no deadline of its own. */
        val RETENTION: Duration = Duration.ofDays(30)
    }
}
