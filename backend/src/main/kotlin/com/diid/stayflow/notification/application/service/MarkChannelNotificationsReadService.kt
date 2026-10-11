package com.diid.stayflow.notification.application.service

import com.diid.stayflow.notification.application.command.MarkChannelNotificationsReadCommand
import com.diid.stayflow.notification.application.port.inbound.MarkChannelNotificationsReadUseCase
import com.diid.stayflow.notification.application.port.outbound.NotificationUnitOfWork
import com.diid.stayflow.notification.application.port.outbound.NotificationUpdates
import com.diid.stayflow.notification.application.result.MarkAllNotificationsReadResult
import com.diid.stayflow.notification.domain.port.outbound.NotificationInboxRepositories
import java.time.Clock

/**
 * The reader has seen the channel, so its message notices are no longer news (R7-android-05). The channel is not
 * looked up: a channel the reader has no notices for, or never belonged to, simply changes nothing.
 */
class MarkChannelNotificationsReadService(
    private val repositories: NotificationInboxRepositories,
    private val access: NotificationAccess,
    private val work: NotificationUnitOfWork,
    private val updates: NotificationUpdates,
    private val boundary: NotificationBoundary,
    private val clock: Clock,
) : MarkChannelNotificationsReadUseCase {
    override fun execute(command: MarkChannelNotificationsReadCommand) =
        boundary.execute {
            work.execute {
                val recipient = access.require(command.actor, command.accommodationId)
                val repository = repositories.of(recipient.audience)
                val count = repository.markChannelRead(recipient.id, command.accommodationId, command.channelId, clock.instant())
                if (count > 0) updates.changed(command.accommodationId, recipient)
                MarkAllNotificationsReadResult(count)
            }
        }
}
