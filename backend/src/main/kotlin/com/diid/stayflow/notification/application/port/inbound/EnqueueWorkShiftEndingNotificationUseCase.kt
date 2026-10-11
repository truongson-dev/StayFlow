package com.diid.stayflow.notification.application.port.inbound

import com.diid.stayflow.notification.application.command.EnqueueWorkShiftEndingNotificationCommand

/** Internal Task contract; repeating an event id for the same recipient adds nothing. */
fun interface EnqueueWorkShiftEndingNotificationUseCase {
    fun execute(command: EnqueueWorkShiftEndingNotificationCommand)
}
