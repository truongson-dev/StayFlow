package com.diid.stayflow.notification.application.command

data class SubscribeNotificationStreamCommand(
    val accommodationId: String,
    val token: String,
)
