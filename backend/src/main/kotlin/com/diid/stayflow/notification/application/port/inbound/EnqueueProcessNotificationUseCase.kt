package com.diid.stayflow.notification.application.port.inbound

import com.diid.stayflow.notification.application.command.EnqueueProcessNotificationCommand

/** Internal Analytic contract; repeating an event id for the same recipient adds nothing. */
fun interface EnqueueProcessNotificationUseCase {
    fun execute(command: EnqueueProcessNotificationCommand)
}
