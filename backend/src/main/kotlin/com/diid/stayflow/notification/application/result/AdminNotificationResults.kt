package com.diid.stayflow.notification.application.result

import java.time.Instant

data class AdminNotificationResult(
    val id: String,
    val kind: String,
    val ticketId: String?,
    /** The hotel of a hotel ticket; null for a ticket an Agency raised about itself. */
    val accommodationId: String?,
    val title: String,
    val body: String,
    val createdAt: Instant,
    val readAt: Instant?,
    val params: Map<String, Any>?,
    /** Present only for a forwarded subscription request. */
    val subscriptionRequestId: String? = null,
)

data class AdminNotificationPageResult(
    val items: List<AdminNotificationResult>,
    val nextCursor: String?,
)
