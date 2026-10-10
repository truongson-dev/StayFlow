package com.diid.stayflow.notification.application.port.inbound

import com.diid.stayflow.notification.application.command.MarkAdminNotificationReadCommand
import com.diid.stayflow.notification.application.command.MarkAllAdminNotificationsReadCommand
import com.diid.stayflow.notification.application.command.SubscribeAdminNotificationStreamCommand
import com.diid.stayflow.notification.application.port.outbound.NotificationStreamSink
import com.diid.stayflow.notification.application.query.ListAdminNotificationsQuery
import com.diid.stayflow.notification.application.query.UnreadAdminNotificationCountQuery
import com.diid.stayflow.notification.application.result.AdminNotificationPageResult
import com.diid.stayflow.notification.application.result.MarkAllNotificationsReadResult
import com.diid.stayflow.notification.application.result.UnreadNotificationCountResult

fun interface ListAdminNotificationsUseCase {
    fun execute(query: ListAdminNotificationsQuery): AdminNotificationPageResult
}

fun interface CountUnreadAdminNotificationsUseCase {
    fun execute(query: UnreadAdminNotificationCountQuery): UnreadNotificationCountResult
}

fun interface MarkAdminNotificationReadUseCase {
    fun execute(command: MarkAdminNotificationReadCommand)
}

fun interface MarkAllAdminNotificationsReadUseCase {
    fun execute(command: MarkAllAdminNotificationsReadCommand): MarkAllNotificationsReadResult
}

fun interface SubscribeAdminNotificationStreamUseCase {
    fun execute(
        command: SubscribeAdminNotificationStreamCommand,
        sink: NotificationStreamSink,
    )
}
