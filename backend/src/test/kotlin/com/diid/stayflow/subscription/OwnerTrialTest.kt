package com.diid.stayflow.subscription

import com.diid.stayflow.subscription.domain.model.OwnerSubscription
import com.diid.stayflow.subscription.domain.model.OwnerTrial
import com.diid.stayflow.subscription.domain.model.SubscriptionOperation
import com.diid.stayflow.subscription.domain.model.SubscriptionTerm
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertFalse
import org.junit.jupiter.api.Assertions.assertNull
import org.junit.jupiter.api.Assertions.assertTrue
import org.junit.jupiter.api.Test
import java.time.Duration
import java.time.Instant

/** Owner decision 2026-10-29 (T25): one free 30-day Business trial per Owner, and a paid plan replaces it at once (Q38). */
class OwnerTrialTest {
    private val now = Instant.parse("2026-11-01T03:00:00Z")

    private fun trial(hadTrial: Boolean = false) = OwnerTrial.start("owner", "hotel", hadTrial, now, "subscription", "revision")

    @Test fun `a new Owner's trial covers its hotel for 30 days at no cost with one hotel, 100 rooms and 50 staff`() {
        val subscription = trial()!!
        assertEquals("TRIAL", subscription.planCode)
        assertEquals("owner", subscription.ownerId)
        assertEquals(setOf("hotel"), subscription.accommodationIds)
        assertEquals(now, subscription.startsAt)
        assertEquals(now.plus(Duration.ofDays(30)), subscription.expiresAt)
        assertEquals(0L, subscription.agreedAmount)
        assertEquals("SYSTEM", subscription.actorType)
        assertEquals(
            listOf(1, 100, 50),
            listOf(subscription.contractPropertyLimit, subscription.contractRoomLimit, subscription.contractStaffLimit),
        )
        assertTrue(subscription.configured)
        assertTrue(subscription.optionCodes.isEmpty())
    }

    @Test fun `an Owner that already had its trial never gets another`() {
        assertNull(trial(hadTrial = true))
    }

    @Test fun `the trial locks at its end like any subscription`() {
        val subscription = trial()!!
        assertFalse(subscription.expired(subscription.expiresAt.minusMillis(1)))
        assertTrue(subscription.expired(subscription.expiresAt))
    }

    @Test fun `a paid plan bought during the trial replaces it at once and drops the trial days left`() {
        val subscription = trial()!!
        val tenDaysIn = now.plus(Duration.ofDays(10))
        val term = SubscriptionTerm.of(subscription, "PRO", emptySet(), 3, tenDaysIn)
        assertEquals(SubscriptionOperation.CHANGE, term.operation)
        assertEquals(tenDaysIn, term.startsAt)
        assertEquals(OwnerSubscription.expiry(tenDaysIn, 3), term.expiresAt)
    }

    @Test fun `a plan bought after the trial ended starts now`() {
        val subscription = trial()!!
        val later = subscription.expiresAt.plus(Duration.ofDays(2))
        val term = SubscriptionTerm.of(subscription, "PRO", emptySet(), 1, later)
        assertEquals(SubscriptionOperation.CHANGE, term.operation)
        assertEquals(later, term.startsAt)
    }
}
