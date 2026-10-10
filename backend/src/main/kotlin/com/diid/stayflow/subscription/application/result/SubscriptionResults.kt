package com.diid.stayflow.subscription.application.result

import java.time.Instant

data class SubscriptionPlanResult(
    val versionId: String,
    val code: String,
    val name: String,
    val propertyLimit: Int?,
    val roomLimit: Int?,
    val staffLimit: Int?,
    val prices: List<SubscriptionPriceResult>,
    val description: String,
    val permissionCodes: Set<String>,
    val revision: Int,
    val available: Boolean,
    val kind: String = "COMBO",
    val componentCodes: Set<String> = emptySet(),
)

data class SubscriptionPriceResult(
    val months: Int,
    val amount: Long,
)

data class PaymentQrResult(
    val scope: String,
    val agencyId: String?,
    val label: String,
    val png: ByteArray,
    val revision: String,
    val updatedAt: Instant,
)
