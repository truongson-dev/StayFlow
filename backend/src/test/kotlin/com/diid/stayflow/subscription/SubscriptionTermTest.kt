package com.diid.stayflow.subscription

import com.diid.stayflow.subscription.domain.model.OwnerSubscription
import com.diid.stayflow.subscription.domain.model.SubscriptionOperation
import com.diid.stayflow.subscription.domain.model.SubscriptionTerm
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Test
import java.time.Instant

/** Owner decision 2026-10-29 (Q38, final): the same plan renews, any other plan replaces the current one at once. */
class SubscriptionTermTest {
    private val start = Instant.parse("2026-01-31T10:00:00Z")
    private val current =
        OwnerSubscription(
            "sub",
            "owner",
            "PRO",
            "rev",
            setOf("hotel"),
            null,
            null,
            null,
            "admin",
            start,
            optionCodes = setOf("AI"),
            months = 3,
        )
    private val during = Instant.parse("2026-03-01T00:00:00Z")

    @Test fun `the same plan and clusters renew from the current expiry and start now once it ended`() {
        val early = SubscriptionTerm.of(current, "PRO", setOf("AI"), 1, during)
        assertEquals(SubscriptionOperation.RENEW, early.operation)
        assertEquals(current.expiresAt, early.startsAt)
        assertEquals(Instant.parse("2026-05-30T10:00:00Z"), early.expiresAt)
        val late = Instant.parse("2026-06-01T00:00:00Z")
        val afterExpiry = SubscriptionTerm.of(current, "PRO", setOf("AI"), 12, late)
        assertEquals(SubscriptionOperation.RENEW, afterExpiry.operation)
        assertEquals(late, afterExpiry.startsAt)
    }

    @Test fun `a first purchase with no subscription yet starts now as a renewal`() {
        val first = SubscriptionTerm.of(null, "PRO", emptySet(), 1, during)
        assertEquals(SubscriptionOperation.RENEW, first.operation)
        assertEquals(during, first.startsAt)
    }

    @Test fun `another plan replaces the current one at once and drops the days it had left`() {
        val change = SubscriptionTerm.of(current, "BUSINESS", setOf("AI"), 6, during)
        assertEquals(SubscriptionOperation.CHANGE, change.operation)
        assertEquals(during, change.startsAt)
        assertEquals(6, change.months)
        assertEquals(OwnerSubscription.expiry(during, 6), change.expiresAt)
    }

    @Test fun `the same plan with other clusters is a change as well`() {
        assertEquals(SubscriptionOperation.CHANGE, SubscriptionTerm.of(current, "PRO", emptySet(), 1, during).operation)
        assertEquals(SubscriptionOperation.CHANGE, SubscriptionTerm.of(current, "PRO", setOf("AI", "PMS"), 1, during).operation)
    }

    @Test fun `a change of an expired plan starts now like any other`() {
        val change = SubscriptionTerm.of(current, "BUSINESS", emptySet(), 1, current.expiresAt.plusSeconds(60))
        assertEquals(SubscriptionOperation.CHANGE, change.operation)
        assertEquals(current.expiresAt.plusSeconds(60), change.startsAt)
    }

    @Test fun `calendar months preserve the first day and local time in Vietnam near the UTC date boundary`() {
        val start = Instant.parse("2026-04-30T20:00:00Z") // 03:00 on 1 May in Vietnam
        val term = SubscriptionTerm.of(null, "PRO", emptySet(), 1, start)
        assertEquals(Instant.parse("2026-05-31T20:00:00Z"), term.expiresAt) // 03:00 on 1 June
    }
}
