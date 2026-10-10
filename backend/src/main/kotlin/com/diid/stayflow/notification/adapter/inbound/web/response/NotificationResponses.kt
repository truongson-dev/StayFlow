package com.diid.stayflow.notification.adapter.inbound.web.response
import java.time.Instant

data class NotificationResponse(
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
    /** Flat interpolation values for client-side translation of [kind]; null for rows stored before params existed. */
    val params: Map<String, Any>? = null,
)

data class NotificationPageResponse(
    val items: List<NotificationResponse>,
    val nextCursor: String?,
)

data class UnreadNotificationCountResponse(
    val count: Long,
)

data class MarkAllNotificationsReadResponse(
    val updated: Int,
)

data class AdminNotificationResponse(
    val id: String,
    val kind: String,
    val ticketId: String?,
    /** The hotel of a hotel ticket; null for a ticket an Agency raised about itself. */
    val accommodationId: String?,
    val title: String,
    val body: String,
    val createdAt: Instant,
    val readAt: Instant?,
    /** Flat interpolation values for client-side translation of [kind]. */
    val params: Map<String, Any>?,
    /** Present only for a forwarded subscription request. */
    val subscriptionRequestId: String? = null,
)

data class AdminNotificationPageResponse(
    val items: List<AdminNotificationResponse>,
    val nextCursor: String?,
)

data class AgencyNotificationResponse(
    val id: String,
    val kind: String,
    /** The ticket or trial request it announces; null when it names no single item. */
    val targetId: String?,
    /** Hotel of a hotel ticket; null for the Agency's own ticket and for other kinds. */
    val accommodationId: String?,
    val title: String,
    val body: String,
    val createdAt: Instant,
    val readAt: Instant?,
    /** Flat interpolation values for client-side translation of [kind]. */
    val params: Map<String, Any>?,
)

data class AgencyNotificationPageResponse(
    val items: List<AgencyNotificationResponse>,
    val nextCursor: String?,
)
