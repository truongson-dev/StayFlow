package com.diid.stayflow.notification.application.port.inbound

import com.diid.stayflow.notification.application.command.MarkAgencyNotificationReadCommand
import com.diid.stayflow.notification.application.command.MarkAllAgencyNotificationsReadCommand
import com.diid.stayflow.notification.application.command.SubscribeAgencyNotificationStreamCommand
import com.diid.stayflow.notification.application.port.outbound.NotificationStreamSink
import com.diid.stayflow.notification.application.query.ListAgencyNotificationsQuery
import com.diid.stayflow.notification.application.query.UnreadAgencyNotificationCountQuery
import com.diid.stayflow.notification.application.result.AgencyNotificationPageResult
import com.diid.stayflow.notification.application.result.MarkAllNotificationsReadResult
import com.diid.stayflow.notification.application.result.UnreadNotificationCountResult

fun interface ListAgencyNotificationsUseCase {
    fun execute(query: ListAgencyNotificationsQuery): AgencyNotificationPageResult
}

fun interface CountUnreadAgencyNotificationsUseCase {
    fun execute(query: UnreadAgencyNotificationCountQuery): UnreadNotificationCountResult
}

fun interface MarkAgencyNotificationReadUseCase {
    fun execute(command: MarkAgencyNotificationReadCommand)
}

fun interface MarkAllAgencyNotificationsReadUseCase {
    fun execute(command: MarkAllAgencyNotificationsReadCommand): MarkAllNotificationsReadResult
}

fun interface SubscribeAgencyNotificationStreamUseCase {
    fun execute(
        command: SubscribeAgencyNotificationStreamCommand,
        sink: NotificationStreamSink,
    )
}
