package com.diid.stayflow.notification.application.result

import java.time.Instant

data class AgencyNotificationResult(
    val id: String,
    val kind: String,
    val targetId: String?,
    val accommodationId: String?,
    val title: String,
    val body: String,
    val createdAt: Instant,
    val readAt: Instant?,
    val params: Map<String, Any>?,
)

data class AgencyNotificationPageResult(
    val items: List<AgencyNotificationResult>,
    val nextCursor: String?,
)
