package com.diid.stayflow.notification.application.service

import com.diid.stayflow.notification.application.command.EnqueueAgencyNotificationCommand
import com.diid.stayflow.notification.application.port.inbound.EnqueueAgencyNotificationUseCase
import com.diid.stayflow.notification.application.port.outbound.NotificationAgencyPermissions
import com.diid.stayflow.notification.application.port.outbound.NotificationAgencyRecipients
import com.diid.stayflow.notification.application.port.outbound.NotificationUnitOfWork
import com.diid.stayflow.notification.application.port.outbound.NotificationUpdates
import com.diid.stayflow.notification.domain.model.AgencyNotification
import com.diid.stayflow.notification.domain.port.outbound.AgencyNotificationRepository
import java.time.Clock
import java.util.UUID

class EnqueueAgencyNotificationService(
    private val notifications: AgencyNotificationRepository,
    private val permissions: NotificationAgencyPermissions,
    private val work: NotificationUnitOfWork,
    private val clock: Clock,
    private val boundary: NotificationBoundary,
    private val updates: NotificationUpdates,
    private val recipients: NotificationAgencyRecipients,
) : EnqueueAgencyNotificationUseCase {
    override fun execute(command: EnqueueAgencyNotificationCommand) =
        boundary.execute {
            work.execute {
                val now = clock.instant()
                recipients
                    .resolve(command.agencyIds)
                    .filter { member -> command.permission?.let { permissions.allows(member.accountId, it) } ?: true }
                    .filter { member ->
                        command.accommodationId == null || member.accommodationIds == null ||
                            command.accommodationId in member.accommodationIds
                    }.filter { member ->
                        member.accommodationIds == null || member.accommodationIds.containsAll(command.requiredAccommodationIds)
                    }.forEach { member ->
                        val notification =
                            AgencyNotification.enqueue(
                                UUID.randomUUID().toString(),
                                member.accountId,
                                command.eventId,
                                command.kind,
                                command.title.take(200),
                                command.body.take(1000),
                                command.targetId,
                                command.accommodationId,
                                now,
                                command.params,
                                member.membershipId,
                            )
                        if (notifications.enqueue(notification)) updates.changed(null, notification.recipient)
                    }
            }
        }
}
