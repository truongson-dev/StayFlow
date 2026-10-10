package com.diid.stayflow.notification.application.result
import java.time.Instant

data class NotificationResult(
    val id: String,
    val kind: String,
    val requestId: String?,
    val title: String,
    val body: String,
    val createdAt: Instant,
    val readAt: Instant?,
    val pushStatus: String,
    val channelId: String? = null,
    val messageId: String? = null,
    val processId: String? = null,
    /** The Support ticket of an Owner ticket notice; null for every other kind. */
    val ticketId: String? = null,
    /** Null for rows stored before params existed; clients then show the stored title and body. */
    val params: Map<String, Any>? = null,
)

data class NotificationPageResult(
    val items: List<NotificationResult>,
    val nextCursor: String?,
)

data class UnreadNotificationCountResult(
    val count: Long,
)

data class MarkAllNotificationsReadResult(
    val updated: Int,
)
