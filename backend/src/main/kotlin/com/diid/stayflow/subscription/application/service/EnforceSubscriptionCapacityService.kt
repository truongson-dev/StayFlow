package com.diid.stayflow.subscription.application.service

import com.diid.stayflow.subscription.application.port.inbound.EnforceSubscriptionCapacityUseCase
import com.diid.stayflow.subscription.application.port.outbound.SubscriptionUnitOfWork
import com.diid.stayflow.subscription.application.port.outbound.SubscriptionUsage
import com.diid.stayflow.subscription.domain.exception.SubscriptionFailure
import com.diid.stayflow.subscription.domain.exception.SubscriptionFailureKind
import com.diid.stayflow.subscription.domain.port.outbound.SubscriptionRepository
import java.time.Clock

class EnforceSubscriptionCapacityService(
    private val work: SubscriptionUnitOfWork,
    private val repository: SubscriptionRepository,
    private val usage: SubscriptionUsage,
    private val clock: Clock,
) : EnforceSubscriptionCapacityUseCase {
    override fun lock() = work.execute { repository.lockCapacity() }

    override fun verify(accommodationId: String) =
        try {
            work.execute {
                val subscription = repository.subscriptionForProperty(accommodationId)
                if (subscription == null) {
                    com.diid.stayflow.subscription.domain.exception.conflict(
                        "SUBSCRIPTION_REQUIRED",
                        "Assign this property to a subscription before increasing its capacity",
                    )
                }
                if (subscription.expired(clock.instant())) {
                    throw SubscriptionFailure(
                        "SUBSCRIPTION_EXPIRED",
                        SubscriptionFailureKind.FORBIDDEN,
                        "The subscription has expired; renew it before increasing capacity",
                        com.diid.stayflow.subscription.application.result
                            .subscriptionExpiredParams(subscription.expiresAt),
                    )
                }
                val plan =
                    com.diid.stayflow.subscription.domain.model.SubscriptionSelections
                        .effective(repository.catalog(), subscription)
                subscription.assess(subscription.accommodationIds.sorted().map(usage::read), plan)
                Unit
            }
        } catch (failure: SubscriptionFailure) {
            throw com.diid.stayflow.subscription.application.result.SubscriptionContextException(
                failure.code,
                failure.kind.name,
                failure.message ?: "Subscription is unavailable",
                failure.params,
            )
        }
}
