package com.diid.stayflow.subscription.adapter.inbound.web.request

data class SubscriptionTermPriceRequest(
    val months: Int,
    val amount: Long,
)

data class SaveSubscriptionPlanRequest(
    val code: String,
    val expectedVersionId: String? = null,
    val name: String,
    val description: String = "",
    val propertyLimit: Int?,
    val roomLimit: Int?,
    val staffLimit: Int?,
    val prices: List<SubscriptionTermPriceRequest>,
    val permissionCodes: Set<String>,
    val available: Boolean = true,
    val kind: String = "COMBO",
    val componentCodes: Set<String> = emptySet(),
)
