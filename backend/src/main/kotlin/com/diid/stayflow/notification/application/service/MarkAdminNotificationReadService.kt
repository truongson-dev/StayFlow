package com.diid.stayflow.notification.application.service

import com.diid.stayflow.notification.application.command.MarkAdminNotificationReadCommand
import com.diid.stayflow.notification.application.port.inbound.MarkAdminNotificationReadUseCase
import com.diid.stayflow.notification.application.port.outbound.NotificationUnitOfWork
import com.diid.stayflow.notification.application.port.outbound.NotificationUpdates
import com.diid.stayflow.notification.domain.exception.NotificationFailureKind
import com.diid.stayflow.notification.domain.exception.notificationRequire
import com.diid.stayflow.notification.domain.port.outbound.AdminNotificationRepository
import java.time.Clock

class MarkAdminNotificationReadService(
    private val notifications: AdminNotificationRepository,
    private val access: NotificationAccess,
    private val work: NotificationUnitOfWork,
    private val updates: NotificationUpdates,
    private val boundary: NotificationBoundary,
    private val clock: Clock,
) : MarkAdminNotificationReadUseCase {
    override fun execute(command: MarkAdminNotificationReadCommand) =
        boundary.execute {
            work.execute {
                val recipient = access.requireAdmin(command.actor)
                notificationRequire(
                    notifications.markRead(recipient.id, command.notificationId, clock.instant()),
                    NotificationFailureKind.NOT_FOUND,
                    "Notification was not found",
                )
                updates.changed(null, recipient)
            }
        }
}
