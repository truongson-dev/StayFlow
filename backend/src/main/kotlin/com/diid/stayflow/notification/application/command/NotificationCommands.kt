package com.diid.stayflow.notification.application.command

data class MarkNotificationReadCommand(
    val actor: NotificationActorInput,
    val accommodationId: String,
    val notificationId: String,
)

data class MarkAllNotificationsReadCommand(
    val actor: NotificationActorInput,
    val accommodationId: String,
    /** Kinds left unread: the client neither lists nor counts them. */
    val excludeKinds: Set<String> = emptySet(),
)

/** The reader opened channel [channelId]: its message notices are read without opening each one. */
data class MarkChannelNotificationsReadCommand(
    val actor: NotificationActorInput,
    val accommodationId: String,
    val channelId: String,
)
