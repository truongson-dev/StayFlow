package com.diid.stayflow.notification.application.command

data class MarkAdminNotificationReadCommand(
    val actor: NotificationActorInput,
    val notificationId: String,
)

data class MarkAllAdminNotificationsReadCommand(
    val actor: NotificationActorInput,
)

data class SubscribeAdminNotificationStreamCommand(
    val token: String,
    /** The connection came through the private admin network; every re-authentication of the stream repeats it. */
    val viaAdminNetwork: Boolean,
)
