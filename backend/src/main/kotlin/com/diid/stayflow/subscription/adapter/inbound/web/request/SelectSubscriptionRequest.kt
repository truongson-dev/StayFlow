package com.diid.stayflow.subscription.adapter.inbound.web.request

data class SelectSubscriptionRequest(
    val subscriptionId: String? = null,
    val expectedRevision: String? = null,
    val planCode: String,
    val optionCodes: List<String>,
    val accommodationIds: List<String>,
    val months: Int,
    val expectedQuote: String? = null,
    val optionQuantities: Map<String, Int> = emptyMap(),
)
