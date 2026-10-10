package com.diid.stayflow.notification.application.port.inbound

import com.diid.stayflow.notification.application.command.EnqueueDebtDueNotificationCommand

/** Internal Finance contract; repeating an event id for the same recipient adds nothing. */
fun interface EnqueueDebtDueNotificationUseCase {
    fun execute(command: EnqueueDebtDueNotificationCommand)
}
