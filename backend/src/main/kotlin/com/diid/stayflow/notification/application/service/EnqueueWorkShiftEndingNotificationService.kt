package com.diid.stayflow.notification.application.service

import com.diid.stayflow.notification.application.command.EnqueueWorkShiftEndingNotificationCommand
import com.diid.stayflow.notification.application.port.inbound.EnqueueWorkShiftEndingNotificationUseCase
import com.diid.stayflow.notification.application.port.outbound.NotificationUnitOfWork
import com.diid.stayflow.notification.application.port.outbound.NotificationUpdates
import com.diid.stayflow.notification.application.port.outbound.PushWakeup
import com.diid.stayflow.notification.domain.model.Notification
import com.diid.stayflow.notification.domain.model.NotificationAudience
import com.diid.stayflow.notification.domain.model.NotificationRecipient
import com.diid.stayflow.notification.domain.port.outbound.PushRepositories
import java.time.Clock
import java.util.UUID

class EnqueueWorkShiftEndingNotificationService(
    private val repositories: PushRepositories,
    private val work: NotificationUnitOfWork,
    private val wakeup: PushWakeup,
    private val clock: Clock,
    private val boundary: NotificationBoundary,
    private val updates: NotificationUpdates,
) : EnqueueWorkShiftEndingNotificationUseCase {
    override fun execute(command: EnqueueWorkShiftEndingNotificationCommand) =
        boundary.execute {
            work.execute {
                repositories.of(NotificationAudience.STAFF).enqueue(
                    Notification.enqueue(
                        UUID.randomUUID().toString(),
                        command.accommodationId,
                        null,
                        command.staffId,
                        command.eventId,
                        KIND,
                        command.title.take(200),
                        command.body.take(1000),
                        command.expiresAt,
                        clock.instant(),
                        params = command.params,
                    ),
                )
                updates.changed(command.accommodationId, NotificationRecipient.staff(command.staffId))
                wakeup.afterCommit()
            }
        }

    companion object {
        const val KIND = "WORK_SHIFT_ENDING"
    }
}
