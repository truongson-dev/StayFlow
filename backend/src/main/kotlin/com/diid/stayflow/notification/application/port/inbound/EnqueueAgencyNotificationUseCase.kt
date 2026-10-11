package com.diid.stayflow.notification.application.port.inbound

import com.diid.stayflow.notification.application.command.EnqueueAgencyNotificationCommand

/** Joins the caller's transaction; an event already delivered to an Agency is not repeated. */
fun interface EnqueueAgencyNotificationUseCase {
    fun execute(command: EnqueueAgencyNotificationCommand)
}
