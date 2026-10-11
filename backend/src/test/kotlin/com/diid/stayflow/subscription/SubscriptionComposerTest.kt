package com.diid.stayflow.subscription

import com.diid.stayflow.subscription.application.command.SelectSubscriptionCommand
import com.diid.stayflow.subscription.application.port.outbound.SubscriptionActor
import com.diid.stayflow.subscription.application.service.SubscriptionComposer
import com.diid.stayflow.subscription.domain.exception.SubscriptionFailure
import com.diid.stayflow.subscription.domain.model.OwnerSubscription
import com.diid.stayflow.subscription.domain.model.SubscriptionOperation
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertNotEquals
import org.junit.jupiter.api.Assertions.assertNull
import org.junit.jupiter.api.Assertions.assertThrows
import org.junit.jupiter.api.Test

/**
 * Owner decision 2026-10-29 (Q38, final): one subscription per Owner, one slot. A purchase of the same plan renews it;
 * any other plan, the trial included, replaces it from the moment it is activated at its full catalog price.
 */
class SubscriptionComposerTest {
    private val now = PurchaseFixture.now
    private val owner = SubscriptionActor("OWNER", "owner")

    private fun compose(
        existing: OwnerSubscription?,
        plan: String,
        months: Int,
        options: List<String> = emptyList(),
        hotels: List<String> = listOf("first"),
        seen: OwnerSubscription? = existing,
        owned: Int = 1,
        preview: Boolean = false,
    ) = SubscriptionComposer(PurchaseFixture.Access(owner), PurchaseFixture.Repository(existing), PurchaseFixture.Owned(owned))
        .compose(owner, SelectSubscriptionCommand(seen?.id, seen?.revision, plan, options, hotels, months), now, preview)

    private fun code(block: () -> Unit) = assertThrows(SubscriptionFailure::class.java, block).code

    @Test fun `quantity changes operation and fingerprint even when capacity is free`() {
        val capacity =
            com.diid.stayflow.subscription.domain.model.SubscriptionPlan(
                "capacity",
                "MORE_ROOMS",
                "Rooms",
                0,
                10,
                0,
                listOf(
                    com.diid.stayflow.subscription.domain.model
                        .SubscriptionPlanPrice(1, 0),
                ),
                kind = "CAPACITY",
            )
        val current = PurchaseFixture.paid("BASE", 1, options = setOf("MORE_ROOMS"))
        val repository =
            object : com.diid.stayflow.subscription.domain.port.outbound.SubscriptionRepository by PurchaseFixture.Repository(current) {
                override fun catalog() = PurchaseFixture.catalog + capacity
            }
        val composer = SubscriptionComposer(PurchaseFixture.Access(owner), repository, PurchaseFixture.Owned())
        val command = SelectSubscriptionCommand(current.id, current.revision, "BASE", listOf("MORE_ROOMS"), listOf("first"), 1)
        val renewal = composer.compose(owner, command, now)
        val changed = composer.compose(owner, command.copy(optionQuantities = mapOf("MORE_ROOMS" to 2)), now)
        assertEquals(renewal.quote.amount, changed.quote.amount)
        assertEquals(SubscriptionOperation.RENEW, renewal.operation)
        assertEquals(SubscriptionOperation.CHANGE, changed.operation)
        assertNotEquals(renewal.quote.token, changed.quote.token)
        assertEquals(mapOf("MORE_ROOMS" to 2), changed.subscription.optionQuantities)
        val changedAgain = composer.compose(owner, command.copy(optionQuantities = mapOf("MORE_ROOMS" to 3)), now)
        assertEquals(SubscriptionOperation.CHANGE, changedAgain.operation)
        assertEquals(changed.quote.amount, changedAgain.quote.amount)
        assertNotEquals(changed.quote.token, changedAgain.quote.token, "Two changes at the same price still bind different quantities")
    }

    @Test fun `preview keeps price and precise capacity violations while purchase refuses`() {
        val actor = PurchaseFixture.Access(owner)
        val repository = PurchaseFixture.Repository(null)
        val composer = SubscriptionComposer(actor, repository, PurchaseFixture.Owned())
        val command = SelectSubscriptionCommand(null, null, "BASE", emptyList(), listOf("first", "second"), 1)
        val preview = composer.compose(owner, command, now, preview = true).quote
        assertEquals(100L, preview.amount)
        assertEquals("properties", preview.capacityViolations.first().resource)
        assertEquals(2L, preview.capacityViolations.first().used)
        assertEquals(1, preview.capacityViolations.first().limit)
        val failure = assertThrows(SubscriptionFailure::class.java) { composer.compose(owner, command, now) }
        assertEquals(mapOf("resource" to "properties", "used" to 2L, "limit" to 1), failure.params)
    }

    @Test fun `buying a plan during the trial ends the trial now and starts the plan now at its full price`() {
        val trial = PurchaseFixture.trial()

        val composed = compose(trial, "PRO", 3)

        assertEquals(SubscriptionOperation.CHANGE, composed.operation)
        assertEquals(trial.id, composed.subscription.id, "the Owner's one subscription, never a second")
        assertEquals("PRO", composed.subscription.planCode)
        assertEquals(now, composed.subscription.startsAt)
        assertEquals(OwnerSubscription.expiry(now, 3), composed.subscription.expiresAt)
        assertEquals(540, composed.quote.amount)
        assertEquals(now, composed.quote.startsAt)
        assertEquals("TRIAL", composed.quote.replacedPlan?.code)
        assertEquals("Dùng thử", composed.quote.replacedPlan?.name)
    }

    @Test fun `changing a running paid plan replaces it now at the new full price without crediting the old days`() {
        val running = PurchaseFixture.paid("PRO", 3)

        val composed = compose(running, "BUSINESS", 1)

        assertEquals(SubscriptionOperation.CHANGE, composed.operation)
        assertEquals(running.id, composed.subscription.id)
        assertEquals(now, composed.subscription.startsAt)
        assertEquals(OwnerSubscription.expiry(now, 1), composed.subscription.expiresAt)
        assertEquals(400, composed.quote.amount)
        assertEquals("PRO", composed.quote.replacedPlan?.code)
    }

    @Test fun `adding a cluster to the same plan is a change as well`() {
        val composed = compose(PurchaseFixture.paid("PRO", 3), "PRO", 1, options = listOf("FEATURE_A"))

        assertEquals(SubscriptionOperation.CHANGE, composed.operation)
        assertEquals(now, composed.subscription.startsAt)
        assertEquals(250, composed.quote.amount)
    }

    @Test fun `the same plan renews and its new months follow the days the current period has left`() {
        val running = PurchaseFixture.paid("PRO", 3)

        val composed = compose(running, "PRO", 3)

        assertEquals(SubscriptionOperation.RENEW, composed.operation)
        assertNull(composed.quote.replacedPlan, "a renewal replaces nothing, so it needs no confirmation")
        assertEquals(running.id, composed.subscription.id)
        assertEquals(running.expiresAt, composed.subscription.startsAt)
        assertEquals(OwnerSubscription.expiry(running.expiresAt, 3), composed.subscription.expiresAt)
        assertEquals(540, composed.quote.amount)
    }

    @Test fun `renewing the same plan after it expired starts now`() {
        val expired = PurchaseFixture.paid("PRO", 1)

        val composed = compose(expired, "PRO", 1)

        assertEquals(SubscriptionOperation.RENEW, composed.operation)
        assertEquals(now, composed.subscription.startsAt)
    }

    @Test fun `a first purchase with no subscription yet starts now`() {
        val composed = compose(null, "PRO", 1)

        assertEquals(SubscriptionOperation.RENEW, composed.operation)
        assertNull(composed.previous)
        assertEquals(now, composed.subscription.startsAt)
    }

    @Test fun `a hotel outside the coverage joins the same plan when the property limit allows it`() {
        val composed = compose(PurchaseFixture.paid("PRO", 3), "PRO", 3, hotels = listOf("first", "second"))

        assertEquals(setOf("first", "second"), composed.subscription.accommodationIds)
    }

    @Test fun `a hotel beyond the property limit needs a bigger plan`() {
        val running = PurchaseFixture.paid("PRO", 3, hotels = setOf("first", "second", "third"))

        assertEquals(
            "SUBSCRIPTION_CAPACITY_EXCEEDED",
            code { compose(running, "PRO", 3, hotels = listOf("first", "second", "third", "fourth")) },
        )
        val bigger = compose(running, "BUSINESS", 3, hotels = listOf("first", "second", "third", "fourth"))
        assertEquals(setOf("first", "second", "third", "fourth"), bigger.subscription.accommodationIds)
    }

    @Test fun `a renewal must keep every hotel the subscription already covers`() {
        val running = PurchaseFixture.paid("PRO", 3, hotels = setOf("first", "second"))

        assertEquals("SUBSCRIPTION_COVERAGE_REQUIRED", code { compose(running, "PRO", 3, hotels = listOf("first")) })
    }

    @Test fun `a caller that has not seen the Owner's subscription is refused instead of creating a second one`() {
        val running = PurchaseFixture.paid("PRO", 3)

        assertEquals("SUBSCRIPTION_CHANGED", code { compose(running, "PRO", 3, seen = null) })
        assertEquals("SUBSCRIPTION_CHANGED", code { compose(running, "PRO", 3, seen = running.copy(revision = "older")) })
        assertEquals("SUBSCRIPTION_CHANGED", code { compose(null, "PRO", 3, seen = running) })
    }

    @Test fun `the quote token tells a renewal from a change of the same months`() {
        val running = PurchaseFixture.paid("PRO", 3)

        val renewal = compose(running, "PRO", 3).quote.token
        assertEquals(renewal, compose(running, "PRO", 3).quote.token)
        assertNotEquals(renewal, compose(running, "BUSINESS", 3).quote.token)
    }

    @Test fun `changing a trial or a paid plan may leave only the selected hotel covered`() {
        for (current in listOf(
            PurchaseFixture.trial("first", "second"),
            PurchaseFixture.paid("BUSINESS", 3, hotels = setOf("first", "second")),
        )) {
            val changed = compose(current, "BASE", 1, hotels = listOf("second"))
            assertEquals(SubscriptionOperation.CHANGE, changed.operation)
            assertEquals(setOf("second"), changed.subscription.accommodationIds)
            assertEquals(now, changed.subscription.startsAt)
            assertEquals(100, changed.quote.amount)
        }
    }

    private fun hotels(count: Int) = (1..count).map { "hotel-$it" }

    @Test fun `five hotels on a two-hotel plan need exactly two`() {
        val one = assertThrows(SubscriptionFailure::class.java) { compose(null, "DUO", 1, hotels = hotels(1), owned = 5) }
        assertEquals("SUBSCRIPTION_COVERAGE_INCOMPLETE", one.code)
        assertEquals(mapOf("resource" to "coverage", "used" to 1L, "limit" to 2), one.params)

        assertEquals(setOf("hotel-1", "hotel-2"), compose(null, "DUO", 1, hotels = hotels(2), owned = 5).subscription.accommodationIds)
        assertEquals("SUBSCRIPTION_CAPACITY_EXCEEDED", code { compose(null, "DUO", 1, hotels = hotels(3), owned = 5) })
    }

    @Test fun `one hotel on a two-hotel plan is full and a hotel created later joins by itself`() {
        assertEquals(setOf("hotel-1"), compose(null, "DUO", 1, hotels = hotels(1), owned = 1).subscription.accommodationIds)
    }

    @Test fun `two hotels on a two-hotel plan cannot leave one place empty`() {
        assertEquals("SUBSCRIPTION_COVERAGE_INCOMPLETE", code { compose(null, "DUO", 1, hotels = hotels(1), owned = 2) })
        assertEquals(2, compose(null, "DUO", 1, hotels = hotels(2), owned = 2).subscription.accommodationIds.size)
    }

    @Test fun `a preview reports the empty place as a violation and never refuses`() {
        val quote = compose(null, "DUO", 1, hotels = hotels(1), owned = 5, preview = true).quote

        assertEquals(150, quote.amount)
        val issue = quote.capacityViolations.single()
        assertEquals("coverage", issue.resource)
        assertEquals(1L, issue.used)
        assertEquals(2, issue.limit)
        assertEquals(emptyList<Any>(), compose(null, "DUO", 1, hotels = hotels(2), owned = 5, preview = true).quote.capacityViolations)
    }

    @Test fun `a renewal that leaves an empty place must fill it with the Owner's other hotels`() {
        val running = PurchaseFixture.paid("DUO", 3, hotels = setOf("hotel-1"))

        assertEquals("SUBSCRIPTION_COVERAGE_INCOMPLETE", code { compose(running, "DUO", 3, hotels = hotels(1), owned = 4) })
        val filled = compose(running, "DUO", 3, hotels = hotels(2), owned = 4)
        assertEquals(SubscriptionOperation.RENEW, filled.operation)
        assertEquals(setOf("hotel-1", "hotel-2"), filled.subscription.accommodationIds)
    }

    @Test fun `an Owner whose plan expired with more hotels than the limit can still buy`() {
        val expired = PurchaseFixture.paid("DUO", 1, hotels = setOf("hotel-1", "hotel-2"))

        assertEquals(setOf("hotel-1", "hotel-2"), compose(expired, "DUO", 1, hotels = hotels(2), owned = 6).subscription.accommodationIds)
    }

    @Test fun `the rule counts the hotels the Owner has, whatever the actor selects`() {
        // A partly assigned Agency sees one hotel of five and still gets the shortfall, so it cannot lower the requirement.
        assertEquals(
            "coverage",
            compose(null, "DUO", 1, hotels = hotels(1), owned = 5, preview = true)
                .quote.capacityViolations
                .single()
                .resource,
        )
    }
}
