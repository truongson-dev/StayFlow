package com.diid.stayflow.notification.application.port.inbound

import com.diid.stayflow.notification.application.command.EnqueueChannelMessageNotificationCommand

fun interface EnqueueChannelMessageNotificationUseCase {
    fun execute(command: EnqueueChannelMessageNotificationCommand)
}
