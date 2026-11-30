package com.diid.stayflow.subscription.application.result

data class SubscriptionQuoteResult(
    val token: String,
    val planCode: String,
    val optionCodes: Set<String>,
    val months: Int,
    val amount: Long,
    val propertyLimit: Int,
    val roomLimit: Int,
    val staffLimit: Int,
    val lines: List<SubscriptionQuoteLineResult>,
    /** The period the purchase would leave: it follows the current one for a renewal and starts now for a change. */
    val startsAt: java.time.Instant,
    val expiresAt: java.time.Instant,
    /** The Owner's current plan when this choice differs from it and so ends it; null for a renewal or a first purchase. */
    val replacedPlan: SubscriptionReplacedPlanResult?,
    val optionQuantities: Map<String, Int> = emptyMap(),
    val capacityViolations: List<SubscriptionCapacityViolationResult> = emptyList(),
)

data class SubscriptionReplacedPlanResult(
    val code: String,
    val name: String,
)

data class SubscriptionQuoteLineResult(
    val code: String,
    val name: String,
    val amount: Long,
    val quantity: Int = 1,
)

data class SubscriptionCapacityViolationResult(
    val resource: String,
    val used: Long,
    val limit: Int,
)
