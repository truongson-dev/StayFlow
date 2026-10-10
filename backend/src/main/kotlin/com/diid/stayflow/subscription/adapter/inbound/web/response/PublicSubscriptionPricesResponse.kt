package com.diid.stayflow.subscription.adapter.inbound.web.response

data class PublicSubscriptionPricesResponse(
    val code: String,
    val prices: List<SubscriptionPriceResponse>,
)

data class SubscriptionPricesResponse(
    val code: String,
    val versionId: String,
    val prices: List<SubscriptionEditorTermPriceResponse>,
)

data class SubscriptionEditorTermPriceResponse(
    val months: Int,
    val amount: Long?,
    val discountBps: Int?,
    val estimated: Boolean,
)
