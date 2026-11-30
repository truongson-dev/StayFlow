package com.diid.stayflow.subscription.application.result

import java.time.Instant

data class SubscriptionRequestResult(
    val id: String,
    val ownerId: String,
    val agencyId: String,
    val accommodationIds: Set<String>,
    val subscriptionId: String?,
    val operation: String,
    val planCode: String,
    val optionCodes: Set<String>,
    val months: Int,
    val quotedAmount: Long,
    val status: String,
    val revision: String,
    val createdAt: Instant,
    val updatedAt: Instant,
    val forwardedAt: Instant?,
    val forwardNote: String?,
    val decidedAt: Instant?,
    val rejectReason: String?,
    val agreedAmount: Long?,
    val optionQuantities: Map<String, Int> = emptyMap(),
)

data class SubscriptionRequestPage(
    val items: List<SubscriptionRequestResult>,
    val page: Int,
    val size: Int,
    val hasNext: Boolean,
)
