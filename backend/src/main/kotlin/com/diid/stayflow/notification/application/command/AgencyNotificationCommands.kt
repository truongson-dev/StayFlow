package com.diid.stayflow.notification.application.command

data class MarkAgencyNotificationReadCommand(
    val actor: NotificationActorInput,
    val notificationId: String,
)

data class MarkAllAgencyNotificationsReadCommand(
    val actor: NotificationActorInput,
)

data class SubscribeAgencyNotificationStreamCommand(
    val token: String,
)
