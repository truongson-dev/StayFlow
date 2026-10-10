package com.diid.stayflow.notification.application.service

import com.diid.stayflow.notification.application.command.MarkAllAdminNotificationsReadCommand
import com.diid.stayflow.notification.application.port.inbound.MarkAllAdminNotificationsReadUseCase
import com.diid.stayflow.notification.application.port.outbound.NotificationUnitOfWork
import com.diid.stayflow.notification.application.port.outbound.NotificationUpdates
import com.diid.stayflow.notification.application.result.MarkAllNotificationsReadResult
import com.diid.stayflow.notification.domain.port.outbound.AdminNotificationRepository
import java.time.Clock

class MarkAllAdminNotificationsReadService(
    private val notifications: AdminNotificationRepository,
    private val access: NotificationAccess,
    private val work: NotificationUnitOfWork,
    private val updates: NotificationUpdates,
    private val boundary: NotificationBoundary,
    private val clock: Clock,
) : MarkAllAdminNotificationsReadUseCase {
    override fun execute(command: MarkAllAdminNotificationsReadCommand) =
        boundary.execute {
            work.execute {
                val recipient = access.requireAdmin(command.actor)
                val count = notifications.markAllRead(recipient.id, clock.instant())
                if (count > 0) updates.changed(null, recipient)
                MarkAllNotificationsReadResult(count)
            }
        }
}
