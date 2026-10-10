package com.diid.stayflow.subscription.application.service

import com.diid.stayflow.subscription.application.port.inbound.ReadPropertyEntitlementsUseCase
import com.diid.stayflow.subscription.application.port.outbound.SubscriptionUnitOfWork
import com.diid.stayflow.subscription.application.port.outbound.SubscriptionUsage
import com.diid.stayflow.subscription.application.result.PropertyEntitlementsResult
import com.diid.stayflow.subscription.domain.model.SubscriptionSelections
import com.diid.stayflow.subscription.domain.port.outbound.SubscriptionRepository
import java.time.Clock

/** Evaluated per request against the application clock, so the expiry lock needs no job. */
class ReadPropertyEntitlementsService(
    private val work: SubscriptionUnitOfWork,
    private val repository: SubscriptionRepository,
    private val usage: SubscriptionUsage,
    private val clock: Clock,
) : ReadPropertyEntitlementsUseCase {
    override fun execute(accommodationId: String) =
        work.execute {
            val subscription = repository.subscriptionForProperty(accommodationId)
            when {
                subscription == null -> {
                    PropertyEntitlementsResult(usage.owner(accommodationId), null)
                }

                subscription.expired(clock.instant()) -> {
                    PropertyEntitlementsResult(subscription.ownerId, null, subscription.expiresAt, true)
                }

                else -> {
                    PropertyEntitlementsResult(
                        subscription.ownerId,
                        repository.catalog().let { plans ->
                            if (plans.none { it.code == subscription.planCode }) {
                                null
                            } else {
                                SubscriptionSelections.effective(plans, subscription).permissionCodes
                            }
                        },
                        subscription.expiresAt,
                    )
                }
            }
        }
}
