package com.diid.stayflow.subscription.adapter.inbound.web.request

data class ReviewSubscriptionRequestRequest(
    val expectedRevision: String,
    /** Forward: an optional note to Admin. Reject: the required reason. Cancel: ignored when absent. */
    val text: String? = null,
)

data class ActivateSubscriptionRequestRequest(
    val expectedRevision: String,
    val agreedAmount: Long,
)
