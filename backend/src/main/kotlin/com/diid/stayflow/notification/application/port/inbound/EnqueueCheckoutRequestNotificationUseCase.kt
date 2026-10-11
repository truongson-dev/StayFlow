package com.diid.stayflow.notification.application.port.inbound

import com.diid.stayflow.notification.application.command.EnqueueCheckoutRequestNotificationCommand

/** Internal Booking contract; repeating an event id for the same recipient adds nothing. */
fun interface EnqueueCheckoutRequestNotificationUseCase {
    fun execute(command: EnqueueCheckoutRequestNotificationCommand)
}
