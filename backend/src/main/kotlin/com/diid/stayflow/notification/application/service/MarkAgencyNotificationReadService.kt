package com.diid.stayflow.notification.application.service

import com.diid.stayflow.notification.application.command.MarkAgencyNotificationReadCommand
import com.diid.stayflow.notification.application.port.inbound.MarkAgencyNotificationReadUseCase
import com.diid.stayflow.notification.application.port.outbound.NotificationAgencyReadScope
import com.diid.stayflow.notification.application.port.outbound.NotificationUnitOfWork
import com.diid.stayflow.notification.application.port.outbound.NotificationUpdates
import com.diid.stayflow.notification.domain.exception.NotificationFailureKind
import com.diid.stayflow.notification.domain.exception.notificationRequire
import com.diid.stayflow.notification.domain.port.outbound.AgencyNotificationRepository
import java.time.Clock

class MarkAgencyNotificationReadService(
    private val notifications: AgencyNotificationRepository,
    private val access: NotificationAccess,
    private val scopes: NotificationAgencyReadScope,
    private val work: NotificationUnitOfWork,
    private val updates: NotificationUpdates,
    private val boundary: NotificationBoundary,
    private val clock: Clock,
) : MarkAgencyNotificationReadUseCase {
    override fun execute(command: MarkAgencyNotificationReadCommand) =
        boundary.execute {
            work.execute {
                val recipient = access.requireAgency(command.actor)
                notificationRequire(
                    notifications.markRead(scopes.read(recipient.id), command.notificationId, clock.instant()),
                    NotificationFailureKind.NOT_FOUND,
                    "Notification was not found",
                )
                updates.changed(null, recipient)
            }
        }
}
