package com.diid.stayflow.notification.application.command

/** Caller-facing identity facts; domain actor types remain internal to Notification. */
data class NotificationActorInput(
    val kind: String,
    val id: String,
    val accommodationId: String?,
)
