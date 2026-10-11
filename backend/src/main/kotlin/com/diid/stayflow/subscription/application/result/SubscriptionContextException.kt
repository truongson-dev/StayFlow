package com.diid.stayflow.subscription.application.result

/** Stable failure contract for application callers; Subscription domain exceptions stay inside the context. */
class SubscriptionContextException(
    val code: String,
    val kind: String,
    override val message: String,
    val params: Map<String, Any> = emptyMap(),
) : RuntimeException(message)
