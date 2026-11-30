package com.diid.stayflow.subscription.application.service

import com.diid.stayflow.subscription.application.command.CoverNewPropertyCommand
import com.diid.stayflow.subscription.application.port.inbound.CoverNewPropertyUseCase
import com.diid.stayflow.subscription.application.port.outbound.SubscriptionUnitOfWork
import com.diid.stayflow.subscription.application.result.SubscriptionContextException
import com.diid.stayflow.subscription.domain.exception.SubscriptionFailure
import com.diid.stayflow.subscription.domain.model.OwnerTrial
import com.diid.stayflow.subscription.domain.model.SubscriptionSelections
import com.diid.stayflow.subscription.domain.port.outbound.SubscriptionRepository
import java.time.Clock
import java.time.Instant
import java.util.UUID

/**
 * Owner decision 2026-10-29 (Q38, final): an Owner has one subscription, so a new hotel never gets one of its own. The
 * Owner's first hotel starts its one trial; a later hotel joins the Owner's plan while the plan's property limit
 * allows it, and otherwise stays uncovered until the Owner changes to a bigger plan.
 */
class CoverNewPropertyService(
    private val work: SubscriptionUnitOfWork,
    private val repository: SubscriptionRepository,
    private val clock: Clock,
) : CoverNewPropertyUseCase {
    override fun cover(command: CoverNewPropertyCommand): Instant? =
        try {
            work.execute {
                // Under the capacity lock, so two hotels created at once for one Owner cannot both pass the ledger or the limit.
                repository.lockCapacity()
                val now = clock.instant()
                val current = repository.subscriptionOfOwner(command.ownerId)
                if (current == null) {
                    OwnerTrial
                        .start(
                            command.ownerId,
                            command.accommodationId,
                            repository.trialGranted(command.ownerId),
                            now,
                            UUID.randomUUID().toString(),
                            UUID.randomUUID().toString(),
                        )?.also {
                            repository.saveSubscription(it, null)
                            repository.recordTrial(it.ownerId, it.id, it.startsAt)
                        }?.expiresAt
                } else {
                    val plan = SubscriptionSelections.effective(repository.catalog(), current)
                    current
                        .admitting(command.accommodationId, plan, now, UUID.randomUUID().toString())
                        ?.let { repository.saveSubscription(it, current.revision) }
                    null
                }
            }
        } catch (failure: SubscriptionFailure) {
            throw SubscriptionContextException(
                failure.code,
                failure.kind.name,
                failure.message ?: "Subscription is unavailable",
                failure.params,
            )
        }
}
