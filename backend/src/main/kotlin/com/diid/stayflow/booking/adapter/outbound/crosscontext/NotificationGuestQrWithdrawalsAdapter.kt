package com.diid.stayflow.booking.adapter.outbound.crosscontext

import com.diid.stayflow.booking.application.port.outbound.GuestQrWithdrawals
import com.diid.stayflow.notification.application.command.WithdrawGuestQrNotificationsCommand
import com.diid.stayflow.notification.application.port.inbound.WithdrawGuestQrNotificationsUseCase

/** Notification's withdrawal of the guest QR hand-overs of a stay that ended or moved; joins the caller's transaction. */
class NotificationGuestQrWithdrawalsAdapter(
    private val withdraw: WithdrawGuestQrNotificationsUseCase,
) : GuestQrWithdrawals {
    override fun withdraw(
        accommodationId: String,
        reservationId: String,
    ) {
        bookingContext { withdraw.execute(WithdrawGuestQrNotificationsCommand(accommodationId, reservationId)) }
    }
}
