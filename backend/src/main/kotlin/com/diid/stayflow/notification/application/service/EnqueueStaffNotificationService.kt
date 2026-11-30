package com.diid.stayflow.notification.application.service

import com.diid.stayflow.notification.application.command.EnqueueStaffNotificationCommand
import com.diid.stayflow.notification.application.port.inbound.EnqueueStaffNotificationUseCase
import com.diid.stayflow.notification.application.port.outbound.NotificationUnitOfWork
import com.diid.stayflow.notification.application.port.outbound.PushWakeup
import com.diid.stayflow.notification.domain.model.Notification
import com.diid.stayflow.notification.domain.model.NotificationRecipient
import com.diid.stayflow.notification.domain.port.outbound.PushRepository
import java.time.Clock
import java.util.UUID

class EnqueueStaffNotificationService(
    private val repository: PushRepository,
    private val work: NotificationUnitOfWork,
    private val wakeup: PushWakeup,
    private val clock: Clock,
    private val boundary: NotificationBoundary,
    private val updates: com.diid.stayflow.notification.application.port.outbound.NotificationUpdates =
        com.diid.stayflow.notification.application.port.outbound
            .NotificationUpdates {
                _,
                _,
                ->
            },
) : EnqueueStaffNotificationUseCase {
    override fun execute(command: EnqueueStaffNotificationCommand) =
        boundary.execute {
            work.execute {
                val now = clock.instant()
                command.staffIds.forEach { staffId ->
                    repository.enqueue(
                        Notification.enqueue(
                            UUID.randomUUID().toString(),
                            command.accommodationId,
                            command.requestId,
                            staffId,
                            command.eventId,
                            command.kind,
                            command.title,
                            command.body,
                            command.expiresAt,
                            now,
                            params = command.params,
                        ),
                    )
                    updates.changed(command.accommodationId, NotificationRecipient.staff(staffId))
                }
                wakeup.afterCommit()
            }
        }
}
