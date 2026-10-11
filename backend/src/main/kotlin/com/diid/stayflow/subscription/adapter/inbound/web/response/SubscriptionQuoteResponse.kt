package com.diid.stayflow.subscription.adapter.inbound.web.response

data class SubscriptionQuoteResponse(
    val token: String,
    val planCode: String,
    val optionCodes: Set<String>,
    val months: Int,
    val amount: Long,
    val propertyLimit: Int,
    val roomLimit: Int,
    val staffLimit: Int,
    val lines: List<SubscriptionQuoteLineResponse>,
    val startsAt: java.time.Instant,
    val expiresAt: java.time.Instant,
    val replacedPlan: SubscriptionReplacedPlanResponse?,
    val optionQuantities: Map<String, Int> = emptyMap(),
    val capacityViolations: List<SubscriptionCapacityViolationResponse> = emptyList(),
)

data class SubscriptionReplacedPlanResponse(
    val code: String,
    val name: String,
)

data class SubscriptionQuoteLineResponse(
    val code: String,
    val name: String,
    val amount: Long,
    val quantity: Int = 1,
)

data class SubscriptionCapacityViolationResponse(
    val resource: String,
    val used: Long,
    val limit: Int,
)
