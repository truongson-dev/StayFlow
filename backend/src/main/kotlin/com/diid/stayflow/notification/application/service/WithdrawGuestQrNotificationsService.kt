package com.diid.stayflow.notification.application.service

import com.diid.stayflow.notification.application.command.WithdrawGuestQrNotificationsCommand
import com.diid.stayflow.notification.application.port.inbound.WithdrawGuestQrNotificationsUseCase
import com.diid.stayflow.notification.application.port.outbound.NotificationUnitOfWork
import com.diid.stayflow.notification.application.port.outbound.NotificationUpdates
import com.diid.stayflow.notification.domain.model.NotificationRecipient
import com.diid.stayflow.notification.domain.port.outbound.NotificationInboxRepository
import java.time.Clock

/**
 * A reversed check-in withdraws the stay's guest QR hand-over: the `GUEST_QR_READY` notices naming its reservation are
 * read now, their pending pushes cancelled, and each recipient's app refreshes its inbox, so the phone never pops a QR
 * for a stay that no longer exists.
 */
class WithdrawGuestQrNotificationsService(
    private val inbox: NotificationInboxRepository,
    private val work: NotificationUnitOfWork,
    private val updates: NotificationUpdates,
    private val clock: Clock,
    private val boundary: NotificationBoundary,
) : WithdrawGuestQrNotificationsUseCase {
    override fun execute(command: WithdrawGuestQrNotificationsCommand) =
        boundary.execute {
            work.execute {
                val recipients =
                    inbox.withdraw(
                        command.accommodationId,
                        EnqueueGuestQrReadyNotificationService.KIND,
                        RESERVATION,
                        command.reservationId,
                        clock.instant(),
                    )
                recipients.distinct().forEach { updates.changed(command.accommodationId, NotificationRecipient.staff(it)) }
                recipients.size
            }
        }

    private companion object {
        const val RESERVATION = "reservationId"
    }
}
