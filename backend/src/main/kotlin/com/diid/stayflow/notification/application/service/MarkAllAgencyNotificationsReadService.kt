package com.diid.stayflow.notification.application.service

import com.diid.stayflow.notification.application.command.MarkAllAgencyNotificationsReadCommand
import com.diid.stayflow.notification.application.port.inbound.MarkAllAgencyNotificationsReadUseCase
import com.diid.stayflow.notification.application.port.outbound.NotificationAgencyReadScope
import com.diid.stayflow.notification.application.port.outbound.NotificationUnitOfWork
import com.diid.stayflow.notification.application.port.outbound.NotificationUpdates
import com.diid.stayflow.notification.application.result.MarkAllNotificationsReadResult
import com.diid.stayflow.notification.domain.port.outbound.AgencyNotificationRepository
import java.time.Clock

class MarkAllAgencyNotificationsReadService(
    private val notifications: AgencyNotificationRepository,
    private val access: NotificationAccess,
    private val scopes: NotificationAgencyReadScope,
    private val work: NotificationUnitOfWork,
    private val updates: NotificationUpdates,
    private val boundary: NotificationBoundary,
    private val clock: Clock,
) : MarkAllAgencyNotificationsReadUseCase {
    override fun execute(command: MarkAllAgencyNotificationsReadCommand) =
        boundary.execute {
            work.execute {
                val recipient = access.requireAgency(command.actor)
                val count = notifications.markAllRead(scopes.read(recipient.id), clock.instant())
                if (count > 0) updates.changed(null, recipient)
                MarkAllNotificationsReadResult(count)
            }
        }
}
