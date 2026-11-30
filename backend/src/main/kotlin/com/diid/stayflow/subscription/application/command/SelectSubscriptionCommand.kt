package com.diid.stayflow.subscription.application.command

data class SelectSubscriptionCommand(
    /** The Owner's one subscription as the caller last saw it; both null when the Owner has none yet. */
    val subscriptionId: String?,
    val expectedRevision: String?,
    val planCode: String,
    val optionCodes: List<String>,
    val accommodationIds: List<String>,
    /** The months bought (1, 3, 6 or 12). Whether they renew the current plan or replace it follows from the plan chosen. */
    val months: Int,
    val expectedQuote: String? = null,
    val optionQuantities: Map<String, Int> = emptyMap(),
)
