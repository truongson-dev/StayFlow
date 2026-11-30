package com.diid.stayflow.subscription.application.result

data class SubscriptionPricesResult(
    val code: String,
    val versionId: String,
    val prices: List<SubscriptionTermPriceResult>,
)

data class SubscriptionTermPriceResult(
    val months: Int,
    val amount: Long?,
    val discountBps: Int?,
    val estimated: Boolean,
)

data class PublicSubscriptionPricesResult(
    val code: String,
    val prices: List<SubscriptionPriceResult>,
)
