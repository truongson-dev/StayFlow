package com.diid.stayflow.subscription

import com.diid.stayflow.subscription.application.command.CoverNewPropertyCommand
import com.diid.stayflow.subscription.application.port.outbound.SubscriptionUnitOfWork
import com.diid.stayflow.subscription.application.result.SubscriptionContextException
import com.diid.stayflow.subscription.application.service.CoverNewPropertyService
import com.diid.stayflow.subscription.domain.exception.SubscriptionFailure
import com.diid.stayflow.subscription.domain.exception.SubscriptionFailureKind
import com.diid.stayflow.subscription.domain.model.OwnerSubscription
import com.diid.stayflow.subscription.domain.model.OwnerTrial
import com.diid.stayflow.subscription.domain.model.SubscriptionPlan
import com.diid.stayflow.subscription.domain.model.SubscriptionPlanPrice
import com.diid.stayflow.subscription.domain.port.outbound.SubscriptionRepository
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertNotEquals
import org.junit.jupiter.api.Assertions.assertNull
import org.junit.jupiter.api.Assertions.assertThrows
import org.junit.jupiter.api.Assertions.assertTrue
import org.junit.jupiter.api.Test
import org.mockito.Mockito.mock
import java.time.Clock
import java.time.Instant
import java.time.ZoneOffset

/** Owner decision 2026-10-29 (Q38, final): a new hotel never gets a subscription of its own. */
class CoverNewPropertyServiceTest {
    private val now = Instant.parse("2026-11-01T03:00:00Z")
    private val work =
        object : SubscriptionUnitOfWork {
            override fun <T> execute(block: () -> T): T = block()
        }
    private val command = CoverNewPropertyCommand("owner", "hotel")
    private val catalog =
        listOf(
            SubscriptionPlan("base1", "BASE", "Nền", 1, 20, 5, listOf(SubscriptionPlanPrice(1, 100)), kind = "BASE"),
            SubscriptionPlan("pro1", "PRO", "Pro", 3, 50, 20, listOf(SubscriptionPlanPrice(1, 300))),
            SubscriptionPlan("business1", "BUSINESS", "Business", 2, 100, 50, listOf(SubscriptionPlanPrice(1, 400))),
            SubscriptionPlan("trial1", OwnerTrial.PLAN_CODE, "Dùng thử", null, null, null, emptyList(), available = false),
        )

    private class Ledger(
        private val granted: Boolean,
        private val existing: OwnerSubscription?,
        private val catalog: List<SubscriptionPlan>,
        private val failure: SubscriptionFailure? = null,
    ) : SubscriptionRepository by mock(SubscriptionRepository::class.java) {
        val calls = mutableListOf<String>()
        val saved = mutableListOf<Pair<OwnerSubscription, String?>>()

        override fun lockCapacity() {
            calls += "lock"
        }

        override fun catalog() = catalog

        override fun subscriptionOfOwner(ownerId: String) = existing

        override fun trialGranted(ownerId: String) = granted

        override fun saveSubscription(
            subscription: OwnerSubscription,
            expectedRevision: String?,
        ) {
            failure?.let { throw it }
            calls += "save"
            saved += subscription to expectedRevision
        }

        override fun recordTrial(
            ownerId: String,
            subscriptionId: String,
            grantedAt: Instant,
        ) {
            calls += "record:$ownerId:$subscriptionId:$grantedAt"
        }
    }

    private fun service(ledger: Ledger) = CoverNewPropertyService(work, ledger, Clock.fixed(now, ZoneOffset.UTC))

    private fun paid(hotels: Set<String>) =
        OwnerSubscription(
            "subscription",
            "owner",
            "PRO",
            "revision",
            hotels,
            null,
            null,
            null,
            "admin",
            now.minusSeconds(86400),
            configured = true,
            months = 3,
            agreedAmount = 900,
            startsAt = now.minusSeconds(86400),
        )

    @Test fun `the first hotel of an Owner starts its trial under the capacity lock and records it in the ledger`() {
        val ledger = Ledger(granted = false, existing = null, catalog)

        service(ledger).cover(command)

        val (trial, expectedRevision) = ledger.saved.single()
        assertEquals(listOf("lock", "save", "record:owner:${trial.id}:$now"), ledger.calls)
        assertNull(expectedRevision, "a trial is always a new subscription")
        assertEquals("TRIAL", trial.planCode)
        assertEquals(setOf("hotel"), trial.accommodationIds)
        assertEquals(now, trial.startsAt)
    }

    @Test fun `an Owner that had its trial but holds no subscription gets nothing`() {
        val ledger = Ledger(granted = true, existing = null, catalog)

        service(ledger).cover(command)

        assertEquals(listOf("lock"), ledger.calls)
        assertTrue(ledger.saved.isEmpty())
    }

    @Test fun `a later hotel joins the Owner's own subscription while the property limit allows it`() {
        val current = paid(setOf("first", "second"))
        val ledger = Ledger(granted = true, existing = current, catalog)

        service(ledger).cover(command)

        val (joined, expectedRevision) = ledger.saved.single()
        assertEquals(listOf("lock", "save"), ledger.calls, "joining a plan records no second trial")
        assertEquals(current.revision, expectedRevision)
        assertEquals(current.id, joined.id, "never a second subscription")
        assertEquals(setOf("first", "second", "hotel"), joined.accommodationIds)
        assertEquals("PRO", joined.planCode)
        assertEquals(current.startsAt, joined.startsAt)
        assertEquals(current.expiresAt, joined.expiresAt)
        assertNotEquals(current.revision, joined.revision)
        assertEquals("system", joined.updatedBy)
    }

    @Test fun `a later hotel beyond the property limit stays uncovered until the Owner changes to a bigger plan`() {
        val ledger = Ledger(granted = true, existing = paid(setOf("first", "second", "third")), catalog)

        service(ledger).cover(command)

        assertEquals(listOf("lock"), ledger.calls)
        assertTrue(ledger.saved.isEmpty())
    }

    @Test fun `a trial covers only the hotels it was granted for, so the next hotel needs a plan`() {
        val trial = OwnerTrial.start("owner", "first", false, now.minusSeconds(60), "trial", "revision")!!
        val ledger = Ledger(granted = true, existing = trial, catalog)

        service(ledger).cover(command)

        assertTrue(ledger.saved.isEmpty())
    }

    @Test fun `a subscription failure reaches the caller as the context failure so the hotel rolls back`() {
        val ledger =
            Ledger(
                granted = false,
                existing = null,
                catalog,
                SubscriptionFailure("SUBSCRIPTION_CHANGED", SubscriptionFailureKind.CONFLICT, "Changed"),
            )

        val failure = assertThrows(SubscriptionContextException::class.java) { service(ledger).cover(command) }

        assertEquals("SUBSCRIPTION_CHANGED", failure.code)
        assertEquals("CONFLICT", failure.kind)
    }
}
