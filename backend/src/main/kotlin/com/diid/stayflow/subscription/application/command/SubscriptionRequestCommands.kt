package com.diid.stayflow.subscription.application.command

data class ReviewSubscriptionRequestCommand(
    val requestId: String,
    val expectedRevision: String,
    /** The Agency's note to Admin when forwarding, or the reason when rejecting. */
    val text: String?,
)

data class ActivateSubscriptionRequestCommand(
    val requestId: String,
    val expectedRevision: String,
    /** What the Owner paid, as the Admin checked it; it may differ from the quoted catalog price. */
    val agreedAmount: Long,
)
