package com.diid.stayflow.notification.application.port.inbound
import com.diid.stayflow.notification.application.command.MarkAllNotificationsReadCommand
import com.diid.stayflow.notification.application.command.MarkChannelNotificationsReadCommand
import com.diid.stayflow.notification.application.command.MarkNotificationReadCommand
import com.diid.stayflow.notification.application.query.ListNotificationsQuery
import com.diid.stayflow.notification.application.query.UnreadNotificationCountQuery
import com.diid.stayflow.notification.application.result.MarkAllNotificationsReadResult
import com.diid.stayflow.notification.application.result.NotificationPageResult
import com.diid.stayflow.notification.application.result.UnreadNotificationCountResult

fun interface ListNotificationsUseCase {
    fun execute(query: ListNotificationsQuery): NotificationPageResult
}

fun interface CountUnreadNotificationsUseCase {
    fun execute(query: UnreadNotificationCountQuery): UnreadNotificationCountResult
}

fun interface MarkNotificationReadUseCase {
    fun execute(command: MarkNotificationReadCommand)
}

fun interface MarkAllNotificationsReadUseCase {
    fun execute(command: MarkAllNotificationsReadCommand): MarkAllNotificationsReadResult
}

/** Reading a channel reads its CHANNEL_MESSAGE notices for that reader; other kinds and other readers stay as they are. */
fun interface MarkChannelNotificationsReadUseCase {
    fun execute(command: MarkChannelNotificationsReadCommand): MarkAllNotificationsReadResult
}
