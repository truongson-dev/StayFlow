package com.diid.stayflow.subscription.application.port.outbound

import com.diid.stayflow.subscription.domain.model.SubscriptionParty
import com.diid.stayflow.subscription.domain.model.SubscriptionRequestEvent

/** What a subscription request notice says; every text is plain. */
data class SubscriptionRequestNotice(
    val event: SubscriptionRequestEvent,
    val planName: String,
    val months: Int,
    val propertyNames: List<String>,
    /** The reject reason; null for every other event. */
    val reason: String?,
)

/** One person a request notice is addressed to, and in which role; the role decides the wording and the page the mail links to. */
data class SubscriptionRequestRecipient(
    val name: String?,
    val email: String,
    val party: SubscriptionParty,
)

/** Sent only after the request step commits; a mail lost with a restart is not recovered. */
fun interface SubscriptionRequestMail {
    fun announce(
        to: SubscriptionRequestRecipient,
        notice: SubscriptionRequestNotice,
    )
}
