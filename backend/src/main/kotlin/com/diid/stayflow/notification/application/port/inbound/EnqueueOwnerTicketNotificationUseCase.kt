package com.diid.stayflow.notification.application.port.inbound

import com.diid.stayflow.notification.application.command.EnqueueOwnerTicketNotificationCommand

/** Internal Support contract; joins the caller's transaction and an event already delivered to the Owner is not repeated. */
fun interface EnqueueOwnerTicketNotificationUseCase {
    fun execute(command: EnqueueOwnerTicketNotificationCommand)
}
