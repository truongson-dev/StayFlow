package com.diid.stayflow.subscription.application.service

import com.diid.stayflow.subscription.application.port.inbound.ReadSubscriptionCatalogUseCase
import com.diid.stayflow.subscription.application.port.outbound.SubscriptionAccess
import com.diid.stayflow.subscription.application.port.outbound.SubscriptionUnitOfWork
import com.diid.stayflow.subscription.domain.model.SubscriptionSelections
import com.diid.stayflow.subscription.domain.port.outbound.SubscriptionRepository

class SubscriptionCatalogService(
    private val work: SubscriptionUnitOfWork,
    private val access: SubscriptionAccess,
    private val repository: SubscriptionRepository,
) : ReadSubscriptionCatalogUseCase {
    override fun entitlements() =
        work.execute {
            access.current()
            access.entitlementCatalog()
        }

    override fun catalog(accommodationId: String?) =
        work.execute {
            val actor = access.current()
            val assigned =
                when {
                    accommodationId != null -> {
                        // The plan belongs to the property's Owner, so a hotel it does not cover yet still shows that plan.
                        val subscription = repository.subscriptionOfOwner(access.usage(actor, accommodationId).ownerId)
                        subscription?.accommodationIds?.forEach { access.propertyAgency(actor, it) }
                        listOfNotNull(subscription)
                    }

                    actor.type == "OWNER" -> {
                        repository.subscriptions(actor.id)
                    }

                    else -> {
                        emptyList()
                    }
                }
            val catalog = repository.catalog()
            val plans = catalog.map { SubscriptionSelections.currentScope(catalog, it) }
            val assignedCodes =
                assigned
                    .flatMap { subscription ->
                        listOf(subscription.planCode) + subscription.optionCodes +
                            (plans.singleOrNull { it.code == subscription.planCode }?.componentCodes ?: emptySet()) +
                            if (subscription.configured) listOf("BASE") else emptyList()
                    }.toSet()
            plans.filter { actor.type == "ADMIN" || it.available || it.code in assignedCodes }.map { it.result() }
        }
}
