package com.diid.stayflow.notification.application.service

import com.diid.stayflow.notification.application.command.EnqueueAdminNotificationCommand
import com.diid.stayflow.notification.application.port.inbound.EnqueueAdminNotificationUseCase
import com.diid.stayflow.notification.application.port.outbound.NotificationUnitOfWork
import com.diid.stayflow.notification.application.port.outbound.NotificationUpdates
import com.diid.stayflow.notification.domain.model.AdminNotification
import com.diid.stayflow.notification.domain.port.outbound.AdminNotificationRepository
import java.time.Clock
import java.util.UUID

class EnqueueAdminNotificationService(
    private val notifications: AdminNotificationRepository,
    private val work: NotificationUnitOfWork,
    private val clock: Clock,
    private val boundary: NotificationBoundary,
    private val updates: NotificationUpdates,
) : EnqueueAdminNotificationUseCase {
    override fun execute(command: EnqueueAdminNotificationCommand) =
        boundary.execute {
            work.execute {
                val now = clock.instant()
                command.adminIds.forEach { adminId ->
                    val notification =
                        AdminNotification.enqueue(
                            UUID.randomUUID().toString(),
                            adminId,
                            command.eventId,
                            command.kind,
                            command.title.take(200),
                            command.body.take(1000),
                            command.ticketId,
                            command.accommodationId,
                            now,
                            command.params,
                            command.subscriptionRequestId,
                        )
                    if (notifications.enqueue(notification)) updates.changed(null, notification.recipient)
                }
            }
        }
}
