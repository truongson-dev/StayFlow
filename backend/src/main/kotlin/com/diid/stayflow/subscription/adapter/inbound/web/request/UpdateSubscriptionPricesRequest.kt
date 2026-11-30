package com.diid.stayflow.subscription.adapter.inbound.web.request

data class UpdateSubscriptionPricesRequest(
    val changes: List<SubscriptionComboPriceRequest>,
)

data class SubscriptionComboPriceRequest(
    val code: String,
    val expectedVersionId: String,
    val monthlyAmount: Long? = null,
    val discounts: List<SubscriptionDiscountRequest> = emptyList(),
)

data class SubscriptionDiscountRequest(
    val months: Int,
    val discountBps: Int?,
)
