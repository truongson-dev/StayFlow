package com.diid.stayflow.notification.application.port.inbound

import com.diid.stayflow.notification.application.command.WithdrawGuestQrNotificationsCommand

/**
 * Internal Booking contract for a reversed check-in; joins its transaction. Every `GUEST_QR_READY` notice of the stay is
 * resolved (read) and its pending push cancelled; answers how many notices changed. A repeat changes nothing.
 */
fun interface WithdrawGuestQrNotificationsUseCase {
    fun execute(command: WithdrawGuestQrNotificationsCommand): Int
}
