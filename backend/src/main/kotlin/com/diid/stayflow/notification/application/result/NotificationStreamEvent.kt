package com.diid.stayflow.notification.application.result

/** Streams invalidate a channel snapshot; message contents are fetched through the read API. */
data class NotificationStreamEvent(
    val audience: String,
    val recipientId: String,
)
