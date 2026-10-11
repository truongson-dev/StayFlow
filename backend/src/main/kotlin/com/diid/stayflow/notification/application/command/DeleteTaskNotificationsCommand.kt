package com.diid.stayflow.notification.application.command

data class DeleteTaskNotificationsCommand(
    val accommodationId: String,
    val requestId: String,
)
