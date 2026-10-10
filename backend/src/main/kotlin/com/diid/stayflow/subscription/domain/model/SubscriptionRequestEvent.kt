package com.diid.stayflow.subscription.domain.model

/** A step of a subscription request that other people must hear about. */
enum class SubscriptionRequestEvent { SUBMITTED, FORWARDED, REJECTED, ACTIVATED, CANCELLED }

/** The people a subscription notice can reach. */
enum class SubscriptionParty { OWNER, AGENCY, ADMIN }

object SubscriptionRequestAudience {
    /**
     * The single policy of who is told. The person who made the step never is: an Owner submitting or cancelling is not
     * told, an Agency forwarding is not told and an Agency rejecting is not told, while an Admin rejecting tells both the
     * Owner and the Agency because neither made that decision.
     */
    fun of(
        event: SubscriptionRequestEvent,
        byAdmin: Boolean = false,
    ): Set<SubscriptionParty> =
        when (event) {
            SubscriptionRequestEvent.SUBMITTED -> {
                setOf(SubscriptionParty.AGENCY)
            }

            SubscriptionRequestEvent.FORWARDED -> {
                setOf(SubscriptionParty.ADMIN)
            }

            SubscriptionRequestEvent.REJECTED -> {
                if (byAdmin) setOf(SubscriptionParty.OWNER, SubscriptionParty.AGENCY) else setOf(SubscriptionParty.OWNER)
            }

            SubscriptionRequestEvent.ACTIVATED -> {
                setOf(SubscriptionParty.OWNER, SubscriptionParty.AGENCY)
            }

            SubscriptionRequestEvent.CANCELLED -> {
                setOf(SubscriptionParty.AGENCY)
            }
        }
}
