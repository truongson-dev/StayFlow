package com.diid.stayflow.notification.application.service

import com.diid.stayflow.notification.application.command.MarkAllNotificationsReadCommand
import com.diid.stayflow.notification.application.port.inbound.MarkAllNotificationsReadUseCase
import com.diid.stayflow.notification.application.port.outbound.NotificationUnitOfWork
import com.diid.stayflow.notification.application.port.outbound.NotificationUpdates
import com.diid.stayflow.notification.application.result.MarkAllNotificationsReadResult
import com.diid.stayflow.notification.domain.port.outbound.NotificationInboxRepositories
import java.time.Clock

class MarkAllNotificationsReadService(
    private val repositories: NotificationInboxRepositories,
    private val access: NotificationAccess,
    private val work: NotificationUnitOfWork,
    private val updates: NotificationUpdates,
    private val boundary: NotificationBoundary,
    private val clock: Clock,
) : MarkAllNotificationsReadUseCase {
    override fun execute(command: MarkAllNotificationsReadCommand) =
        boundary.execute {
            work.execute {
                val recipient = access.require(command.actor, command.accommodationId)
                val repository = repositories.of(recipient.audience)
                val excluded = requireKnownKinds(command.excludeKinds)
                val count = repository.markAllRead(recipient.id, command.accommodationId, clock.instant(), excluded)
                if (count > 0) updates.changed(command.accommodationId, recipient)
                MarkAllNotificationsReadResult(count)
            }
        }
}
