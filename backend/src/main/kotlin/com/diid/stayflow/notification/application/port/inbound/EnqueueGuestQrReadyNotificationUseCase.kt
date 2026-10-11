package com.diid.stayflow.notification.application.port.inbound

import com.diid.stayflow.notification.application.command.EnqueueGuestQrReadyNotificationCommand

/** Internal Booking contract; joins the check-in transaction, and repeating an event id for the same recipient adds nothing. */
fun interface EnqueueGuestQrReadyNotificationUseCase {
    fun execute(command: EnqueueGuestQrReadyNotificationCommand)
}
