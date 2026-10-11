package com.diid.stayflow.notification.application.port.inbound

import com.diid.stayflow.notification.application.command.SubscribeNotificationStreamCommand
import com.diid.stayflow.notification.application.port.outbound.NotificationStreamSink

fun interface SubscribeNotificationStreamUseCase {
    fun execute(
        command: SubscribeNotificationStreamCommand,
        sink: NotificationStreamSink,
    )
}

fun interface PulseNotificationStreamsUseCase {
    fun execute()
}
