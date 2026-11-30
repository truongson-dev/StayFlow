package com.diid.stayflow.notification.application.service

import com.diid.stayflow.notification.application.command.MarkNotificationReadCommand
import com.diid.stayflow.notification.application.port.inbound.MarkNotificationReadUseCase
import com.diid.stayflow.notification.application.port.outbound.NotificationUnitOfWork
import com.diid.stayflow.notification.application.port.outbound.NotificationUpdates
import com.diid.stayflow.notification.domain.exception.NotificationFailureKind
import com.diid.stayflow.notification.domain.exception.notificationRequire
import com.diid.stayflow.notification.domain.port.outbound.NotificationInboxRepositories
import java.time.Clock

class MarkNotificationReadService(
    private val repositories: NotificationInboxRepositories,
    private val access: NotificationAccess,
    private val work: NotificationUnitOfWork,
    private val updates: NotificationUpdates,
    private val boundary: NotificationBoundary,
    private val clock: Clock,
) : MarkNotificationReadUseCase {
    override fun execute(command: MarkNotificationReadCommand) =
        boundary.execute {
            work.execute {
                val recipient = access.require(command.actor, command.accommodationId)
                val repository = repositories.of(recipient.audience)
                notificationRequire(
                    repository.markRead(recipient.id, command.accommodationId, command.notificationId, clock.instant()),
                    NotificationFailureKind.NOT_FOUND,
                    "Notification was not found",
                )
                updates.changed(command.accommodationId, recipient)
            }
        }
}
