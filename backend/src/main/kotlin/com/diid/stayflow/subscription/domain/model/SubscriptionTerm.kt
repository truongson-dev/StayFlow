package com.diid.stayflow.subscription.domain.model

import java.time.Instant

/**
 * Owner decision 2026-10-29 (Q38, final): an Owner has one subscription, and every purchase either carries on the plan
 * the Owner already has or replaces it. [RENEW] is the same plan and clusters again (or a first purchase): the new months
 * follow the current period. [CHANGE] is any other plan or clusters, the trial included: the old plan ends at that
 * moment and the new one starts then at its full price, with no credit for the days left on the old one.
 */
enum class SubscriptionOperation {
    RENEW,
    CHANGE,
    ;

    companion object {
        /** Which of the two a purchase of [planCode] with [optionCodes] is for the Owner's [current] subscription. */
        fun of(
            current: OwnerSubscription?,
            planCode: String,
            optionCodes: Set<String>,
            optionQuantities: Map<String, Int> = emptyMap(),
        ) = if (current == null || current.sameChoice(planCode, optionCodes, optionQuantities)) RENEW else CHANGE
    }
}

/** The paid period a purchase leaves on the Owner's subscription. */
data class SubscriptionTerm(
    val operation: SubscriptionOperation,
    val startsAt: Instant,
    val months: Int,
    val expiresAt: Instant,
) {
    companion object {
        /**
         * A renewal starts at [OwnerSubscription.periodStart], so early renewals keep the remaining days. A change starts
         * [now]: whatever was left of the replaced plan, a trial's days included, is dropped.
         */
        fun of(
            current: OwnerSubscription?,
            planCode: String,
            optionCodes: Set<String>,
            months: Int,
            now: Instant,
            optionQuantities: Map<String, Int> = emptyMap(),
        ): SubscriptionTerm {
            val operation = SubscriptionOperation.of(current, planCode, optionCodes, optionQuantities)
            val start =
                when (operation) {
                    SubscriptionOperation.RENEW -> OwnerSubscription.periodStart(current, now)
                    SubscriptionOperation.CHANGE -> now
                }
            return SubscriptionTerm(operation, start, months, OwnerSubscription.expiry(start, months))
        }
    }
}
