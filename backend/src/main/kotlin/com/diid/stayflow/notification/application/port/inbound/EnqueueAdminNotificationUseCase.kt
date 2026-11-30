package com.diid.stayflow.notification.application.port.inbound

import com.diid.stayflow.notification.application.command.EnqueueAdminNotificationCommand

/** Joins the caller's transaction; an event already delivered to an Admin is not repeated. */
fun interface EnqueueAdminNotificationUseCase {
    fun execute(command: EnqueueAdminNotificationCommand)
}
