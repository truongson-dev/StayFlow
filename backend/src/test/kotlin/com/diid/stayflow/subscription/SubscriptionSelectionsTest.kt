package com.diid.stayflow.subscription

import com.diid.stayflow.subscription.domain.exception.SubscriptionFailure
import com.diid.stayflow.subscription.domain.model.OwnerSubscription
import com.diid.stayflow.subscription.domain.model.SubscriptionFoundation
import com.diid.stayflow.subscription.domain.model.SubscriptionPlan
import com.diid.stayflow.subscription.domain.model.SubscriptionPlanPrice
import com.diid.stayflow.subscription.domain.model.SubscriptionSelections
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertFalse
import org.junit.jupiter.api.Assertions.assertThrows
import org.junit.jupiter.api.Test
import java.time.Instant

class SubscriptionSelectionsTest {
    private val base =
        SubscriptionPlan(
            "base1",
            "BASE",
            "Foundation",
            1,
            20,
            5,
            listOf(SubscriptionPlanPrice(1, 100)),
            permissionCodes = setOf("booking.stay.check_out"),
            kind = "BASE",
        )
    private val features =
        (1..4).map { n ->
            SubscriptionPlan(
                "feature$n",
                "FEATURE_$n",
                "Feature $n",
                0,
                0,
                0,
                listOf(
                    SubscriptionPlanPrice(
                        1,
                        n * 10L,
                    ),
                ),
                permissionCodes = setOf("feature$n.use"),
                kind = "FEATURE",
            )
        }
    private val expansion =
        SubscriptionPlan("extra1", "MORE_ROOMS", "More rooms", 0, 10, 0, listOf(SubscriptionPlanPrice(1, 30)), kind = "CAPACITY")
    private val combo =
        SubscriptionPlan(
            "combo1",
            "COMBO",
            "Combo",
            2,
            50,
            20,
            listOf(SubscriptionPlanPrice(1, 110)),
            componentCodes = setOf("FEATURE_1", "FEATURE_2"),
        )
    private val catalog = listOf(base, expansion, combo) + features

    @Test fun `three capacity blocks multiply price and effective limits and retain quantities`() {
        val quote = SubscriptionSelections.quote(catalog, "BASE", listOf("MORE_ROOMS"), 1, mapOf("MORE_ROOMS" to 3))
        assertEquals(190L, quote.amount)
        assertEquals(50, quote.roomLimit)
        assertEquals(3, quote.lines.last().quantity)
        val subscription =
            OwnerSubscription(
                "sub",
                "owner",
                "BASE",
                "rev",
                setOf("hotel"),
                null,
                null,
                null,
                "admin",
                Instant.EPOCH,
                configured = true,
                optionCodes = quote.optionCodes,
                optionQuantities = quote.optionQuantities,
            )
        assertEquals(50, SubscriptionSelections.effective(catalog, subscription).roomLimit)
        assertEquals(30, SubscriptionSelections.effective(catalog, subscription.copy(optionQuantities = emptyMap())).roomLimit)
        assertEquals(
            20,
            SubscriptionSelections.effective(catalog, subscription.copy(optionCodes = emptySet(), optionQuantities = emptyMap())).roomLimit,
        )
    }

    @Test fun `property room and staff blocks accumulate independently without granting permissions`() {
        val properties = expansion.copy(code = "MORE_PROPERTIES", versionId = "properties", propertyLimit = 1, roomLimit = 0)
        val staff = expansion.copy(code = "MORE_STAFF", versionId = "staff", roomLimit = 0, staffLimit = 5)
        val quote =
            SubscriptionSelections.quote(
                catalog + properties + staff,
                "BASE",
                listOf("MORE_ROOMS", "MORE_PROPERTIES", "MORE_STAFF"),
                1,
                mapOf("MORE_ROOMS" to 3, "MORE_PROPERTIES" to 2, "MORE_STAFF" to 2),
            )
        assertEquals(listOf(3, 50, 15), listOf(quote.propertyLimit, quote.roomLimit, quote.staffLimit))
        assertEquals(310L, quote.amount)
        assertEquals(base.permissionCodes, quote.permissionCodes)
    }

    @Test fun `combos cannot buy capacity and only capacity can have multiple units`() {
        assertThrows(SubscriptionFailure::class.java) {
            SubscriptionSelections.quote(catalog, "COMBO", listOf("FEATURE_1", "FEATURE_2", "MORE_ROOMS"), 1)
        }
        for (quantities in listOf(mapOf("FEATURE_1" to 2), mapOf("MORE_ROOMS" to 0), mapOf("MORE_ROOMS" to -1), mapOf("MISSING" to 1))) {
            assertThrows(SubscriptionFailure::class.java) {
                SubscriptionSelections.quote(catalog, "BASE", listOf("FEATURE_1", "MORE_ROOMS"), 1, quantities)
            }
        }
    }

    @Test fun `every feature subset works independently with the foundation and grants only chosen features`() {
        for (mask in 0 until 16) {
            val selected = features.filterIndexed { i, _ -> mask and (1 shl i) != 0 }
            val quote = SubscriptionSelections.quote(catalog, "BASE", selected.map { it.code }, 1)
            assertEquals(100 + selected.sumOf { it.prices.single().amount }, quote.amount)
            assertEquals(base.permissionCodes + selected.flatMap { it.permissionCodes }, quote.permissionCodes)
            assertEquals(20, quote.roomLimit)
        }
    }

    @Test fun `combo discount includes the foundation and included options exactly once`() {
        val quote = SubscriptionSelections.quote(catalog, "COMBO", listOf("FEATURE_1", "FEATURE_2", "FEATURE_3"), 1)
        assertEquals(140L, quote.amount)
        assertEquals(50, quote.roomLimit)
        assertEquals(setOf("FEATURE_3"), quote.optionCodes)
        assertEquals(listOf("COMBO", "FEATURE_3"), quote.lines.map { it.code })
    }

    @Test fun `a stored combo choice replays to the same quote`() {
        val quote = SubscriptionSelections.quote(catalog, "COMBO", listOf("FEATURE_1", "FEATURE_2", "FEATURE_3"), 1)
        val replayed =
            SubscriptionSelections.quote(
                catalog,
                quote.planCode,
                SubscriptionSelections.selectedOptions(catalog, quote.planCode, quote.optionCodes).sorted(),
                1,
            )
        assertEquals(quote, replayed)
        val alaCarte = SubscriptionSelections.quote(catalog, "BASE", listOf("FEATURE_2"), 1)
        assertEquals(setOf("FEATURE_2"), SubscriptionSelections.selectedOptions(catalog, alaCarte.planCode, alaCarte.optionCodes))
    }

    @Test fun `removing a combo component switches the entire configuration to a la carte`() {
        val quote = SubscriptionSelections.quote(catalog, "COMBO", listOf("FEATURE_2", "MORE_ROOMS"), 1)
        assertEquals("BASE", quote.planCode)
        assertEquals(150L, quote.amount)
        assertEquals(30, quote.roomLimit)
        assertFalse("feature1.use" in quote.permissionCodes)
        assertEquals(1, quote.propertyLimit)
    }

    @Test fun `duplicate options nested combos unknown items and unsupported terms fail closed`() {
        listOf(listOf("FEATURE_1", "FEATURE_1"), listOf("COMBO"), listOf("BASE"), listOf("MISSING")).forEach { options ->
            assertThrows(SubscriptionFailure::class.java) { SubscriptionSelections.quote(catalog, "BASE", options, 1) }
        }
        assertThrows(SubscriptionFailure::class.java) { SubscriptionSelections.quote(catalog, "BASE", emptyList(), 2) }
        assertThrows(SubscriptionFailure::class.java) { SubscriptionSelections.quote(catalog, "BASE", emptyList(), 12) }
    }

    @Test fun `retired options reject new selections but existing subscriptions follow their current grants`() {
        val changed =
            catalog.map {
                if (it.code ==
                    "FEATURE_1"
                ) {
                    it.copy(versionId = "feature1-new", available = false, permissionCodes = setOf("feature1.changed"))
                } else {
                    it
                }
            }
        assertThrows(SubscriptionFailure::class.java) { SubscriptionSelections.quote(changed, "BASE", listOf("FEATURE_1"), 1) }
        val subscribed =
            OwnerSubscription(
                "sub",
                "owner",
                "BASE",
                "rev",
                setOf("hotel"),
                null,
                null,
                null,
                "owner",
                Instant.EPOCH,
                configured = true,
                optionCodes = setOf("FEATURE_1"),
            )
        assertEquals(base.permissionCodes + "feature1.changed", SubscriptionSelections.effective(changed, subscribed).permissionCodes)
    }

    @Test fun `a whole combo assignment carries the foundation and its clusters with the combo's own limits`() {
        val assigned = OwnerSubscription("sub", "owner", "COMBO", "rev", setOf("hotel"), null, null, null, "admin", Instant.EPOCH)
        val effective = SubscriptionSelections.effective(catalog, assigned)
        assertEquals(base.permissionCodes + setOf("feature1.use", "feature2.use"), effective.permissionCodes)
        assertEquals(listOf(2, 50, 20), listOf(effective.propertyLimit, effective.roomLimit, effective.staffLimit))
        // Starter is the foundation alone: a combo without clusters still grants it.
        val starter = combo.copy(code = "STARTER", versionId = "starter1", componentCodes = emptySet(), roomLimit = 20)
        val foundationOnly = SubscriptionSelections.effective(catalog + starter, assigned.copy(planCode = "STARTER"))
        assertEquals(base.permissionCodes, foundationOnly.permissionCodes)
        assertEquals(20, foundationOnly.roomLimit)
    }

    @Test fun `the foundation keeps property work but not PMS synchronization or the AI assistant`() {
        val known =
            setOf(
                "property.accommodation.read",
                "property.room.create",
                "property.pms_sync.onboard",
                "property.pms_sync.realtime",
                "chatbot.chat.use",
            )
        assertEquals(setOf("property.accommodation.read", "property.room.create"), SubscriptionFoundation.required(known))
    }

    @Test fun `price arithmetic does not overflow and capacity cannot exceed the supported bound`() {
        val expensive = catalog.map { it.copy(prices = listOf(SubscriptionPlanPrice(1, 100000000000))) }
        assertEquals(600000000000L, SubscriptionSelections.quote(expensive, "BASE", features.map { it.code } + expansion.code, 1).amount)
        val tooLarge = catalog.map { if (it.code == "MORE_ROOMS") it.copy(roomLimit = 100000) else it }
        assertThrows(SubscriptionFailure::class.java) { SubscriptionSelections.quote(tooLarge, "BASE", listOf("MORE_ROOMS"), 1) }
    }

    @Test fun `options cannot declare dependencies and capacity cannot grant permissions`() {
        assertThrows(SubscriptionFailure::class.java) { features.first().copy(componentCodes = setOf("FEATURE_2")) }
        assertThrows(SubscriptionFailure::class.java) { expansion.copy(permissionCodes = setOf("billing.payment.create")) }
        assertThrows(SubscriptionFailure::class.java) { features.first().copy(roomLimit = 1) }
        assertThrows(SubscriptionFailure::class.java) { base.copy(code = "OTHER_BASE") }
    }

    @Test fun `combo catalog updates apply to existing selections without double counting expansion`() {
        val subscribed =
            OwnerSubscription(
                "sub",
                "owner",
                "COMBO",
                "rev",
                setOf("hotel"),
                null,
                null,
                null,
                "owner",
                Instant.EPOCH,
                configured = true,
                optionCodes = setOf("FEATURE_3", "MORE_ROOMS"),
            )
        val changed =
            catalog.map {
                if (it.code ==
                    "COMBO"
                ) {
                    it.copy(componentCodes = it.componentCodes + "MORE_ROOMS", roomLimit = 70)
                } else {
                    it
                }
            }
        val effective = SubscriptionSelections.effective(changed, subscribed)
        assertEquals(70, effective.roomLimit)
        assertEquals(base.permissionCodes + features.take(3).flatMap { it.permissionCodes }, effective.permissionCodes)
    }

    @Test fun `trial entitlements follow Business edits without copying its clusters or limits`() {
        val trial = PurchaseFixture.trial()
        val trialPlan = PurchaseFixture.catalog.single { it.code == "TRIAL" }
        val business = combo.copy(code = "BUSINESS")
        val original = listOf(base, trialPlan, business) + features
        val before = SubscriptionSelections.effective(original, trial)
        assertEquals(base.permissionCodes + features.take(2).flatMap { it.permissionCodes }, before.permissionCodes)
        val changed = original.map { if (it.code == "BUSINESS") it.copy(componentCodes = setOf("FEATURE_3")) else it }
        val after = SubscriptionSelections.effective(changed, trial)
        assertEquals(base.permissionCodes + features[2].permissionCodes, after.permissionCodes)
        assertEquals(null, after.propertyLimit)
        assertEquals(setOf("FEATURE_3"), SubscriptionSelections.currentScope(changed, trialPlan).componentCodes)
    }
}
