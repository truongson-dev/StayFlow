package com.diid.stayflow.subscription

import com.diid.stayflow.subscription.application.port.outbound.OwnerProperties
import com.diid.stayflow.subscription.application.port.outbound.SubscriptionAccess
import com.diid.stayflow.subscription.application.port.outbound.SubscriptionActor
import com.diid.stayflow.subscription.domain.model.OwnerSubscription
import com.diid.stayflow.subscription.domain.model.OwnerTrial
import com.diid.stayflow.subscription.domain.model.SubscriptionPlan
import com.diid.stayflow.subscription.domain.model.SubscriptionPlanPrice
import com.diid.stayflow.subscription.domain.model.SubscriptionPropertyUsage
import com.diid.stayflow.subscription.domain.model.SubscriptionRequest
import com.diid.stayflow.subscription.domain.port.outbound.SubscriptionRepository
import org.mockito.Mockito.mock
import java.time.Instant

/** One Owner with a small catalog, the stand-ins the purchase services run against, and the subscriptions they start from. */
object PurchaseFixture {
    val now: Instant = Instant.parse("2026-11-10T03:00:00Z")

    /** Starter-like foundation, one cluster and two combos; every price is deliberately different per term. */
    val catalog =
        listOf(
            SubscriptionPlan("base1", "BASE", "Nền", 1, 20, 5, listOf(price(1, 100), price(3, 270)), kind = "BASE"),
            SubscriptionPlan("a1", "FEATURE_A", "Cụm A", 0, 0, 0, listOf(price(1, 50), price(3, 135)), kind = "FEATURE"),
            SubscriptionPlan("duo1", "DUO", "Duo", 2, 40, 10, listOf(price(1, 150), price(3, 405))),
            SubscriptionPlan("pro1", "PRO", "Pro", 3, 50, 20, listOf(price(1, 200), price(3, 540))),
            SubscriptionPlan("biz1", "BUSINESS", "Business", 10, 100, 50, listOf(price(1, 400), price(3, 1080))),
            SubscriptionPlan("trial1", OwnerTrial.PLAN_CODE, "Dùng thử", null, null, null, emptyList(), available = false),
        )

    private fun price(
        months: Int,
        amount: Long,
    ) = SubscriptionPlanPrice(months, amount)

    /** The Owner's trial, ten days in, covering [hotels]. */
    fun trial(vararg hotels: String = arrayOf("first")): OwnerSubscription =
        OwnerTrial
            .start("owner", "first", false, now.minusSeconds(10 * 86400), "subscription", "trial-revision")!!
            .copy(accommodationIds = hotels.toSet())

    /** The Owner's paid [plan] bought 45 days ago for [months]: 1 month has ended, 3 months are still running. */
    fun paid(
        plan: String,
        months: Int,
        options: Set<String> = emptySet(),
        hotels: Set<String> = setOf("first"),
    ) = OwnerSubscription(
        "subscription",
        "owner",
        plan,
        "paid-revision",
        hotels,
        null,
        null,
        null,
        "admin",
        now.minusSeconds(45 * 86400),
        configured = true,
        optionCodes = options,
        months = months,
        agreedAmount = 1,
        startsAt = now.minusSeconds(45 * 86400),
    )

    /** Every hotel belongs to "owner" and every actor may select it; the access rules have their own tests. */
    class Access(
        private val actor: SubscriptionActor,
        private val ownerId: String = "owner",
        private val agencyId: String = "agency",
    ) : SubscriptionAccess by mock(SubscriptionAccess::class.java) {
        override fun current() = actor

        override fun requirePlanManagement(actor: SubscriptionActor) = Unit

        override fun propertyAgency(
            actor: SubscriptionActor,
            accommodationId: String,
        ) = agencyId

        override fun requireSelection(
            actor: SubscriptionActor,
            accommodationId: String,
        ) = Unit

        override fun usage(
            actor: SubscriptionActor,
            accommodationId: String,
        ) = SubscriptionPropertyUsage(accommodationId, ownerId, 1, 1)
    }

    /** The Owner really has [count] hotels, however many the actor selects. */
    class Owned(
        private val count: Int = 1,
    ) : OwnerProperties {
        override fun count(ownerId: String) = count
    }

    /** The Owner's one subscription (or none), its requests and the catalog; it records what is saved and under which revision. */
    class Repository(
        var existing: OwnerSubscription?,
    ) : SubscriptionRepository by mock(SubscriptionRepository::class.java) {
        var automaticCoverageRevision: String? = null

        override fun onlyAutomaticCoverageSince(
            subscriptionId: String,
            revision: String,
        ) = existing?.id == subscriptionId && automaticCoverageRevision == revision

        val saved = mutableListOf<Pair<OwnerSubscription, String?>>()
        val requests = mutableMapOf<String, SubscriptionRequest>()

        override fun request(id: String) = requests[id]

        override fun openRequestCovers(accommodationIds: Set<String>) = false

        override fun saveRequest(
            request: SubscriptionRequest,
            expectedRevision: String?,
        ) {
            requests[request.id] = request
        }

        override fun lockCapacity() = Unit

        override fun catalog() = catalog

        override fun subscriptionOfOwner(ownerId: String) = existing

        override fun saveSubscription(
            subscription: OwnerSubscription,
            expectedRevision: String?,
        ) {
            saved += subscription to expectedRevision
        }
    }
}
