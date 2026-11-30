package com.diid.stayflow.subscription.application.service

import com.diid.stayflow.subscription.application.command.AssignSubscriptionCommand
import com.diid.stayflow.subscription.application.port.inbound.ManageOwnerSubscriptionsUseCase
import com.diid.stayflow.subscription.application.port.outbound.SubscriptionAccess
import com.diid.stayflow.subscription.application.port.outbound.SubscriptionUnitOfWork
import com.diid.stayflow.subscription.application.result.OwnerSubscriptionResult
import com.diid.stayflow.subscription.application.result.SubscriptionConfigurationResult
import com.diid.stayflow.subscription.application.result.SubscriptionUsageResult
import com.diid.stayflow.subscription.domain.exception.forbidden
import com.diid.stayflow.subscription.domain.exception.invalid
import com.diid.stayflow.subscription.domain.exception.missing
import com.diid.stayflow.subscription.domain.model.OwnerSubscription
import com.diid.stayflow.subscription.domain.model.SubscriptionSelections
import com.diid.stayflow.subscription.domain.model.SubscriptionTerm
import com.diid.stayflow.subscription.domain.port.outbound.SubscriptionRepository
import java.time.Clock
import java.time.temporal.ChronoUnit
import java.util.UUID

class OwnerSubscriptionsService(
    private val work: SubscriptionUnitOfWork,
    private val access: SubscriptionAccess,
    private val repository: SubscriptionRepository,
    private val clock: Clock,
) : ManageOwnerSubscriptionsUseCase {
    override fun list(accommodationId: String?) =
        work.execute {
            val actor = access.current()
            if (actor.type == "AGENCY") {
                val property = accommodationId ?: forbidden()
                // The plan belongs to the property's Owner, so a hotel it does not cover yet still shows that plan.
                val owner = access.usage(actor, property).ownerId
                val subscription = repository.subscriptionOfOwner(owner) ?: return@execute emptyList()
                subscription.accommodationIds.forEach { access.propertyAgency(actor, it) }
                return@execute listOf(subscription.result())
            }
            if (actor.type !in setOf("ADMIN", "OWNER")) forbidden()
            repository.subscriptions(if (actor.type == "OWNER") actor.id else null).map { it.result() }
        }

    override fun configuration(accommodationIds: List<String>) =
        work.execute {
            if (accommodationIds.isEmpty() || accommodationIds.size > 100 ||
                accommodationIds.distinct().size != accommodationIds.size
            ) {
                invalid("Invalid coverage")
            }
            val actor = access.current()
            val usage = accommodationIds.map { access.usage(actor, it) }
            if (usage.map { it.ownerId }.distinct().size != 1) invalid("All properties must have the same Owner")
            val current = repository.subscriptionOfOwner(usage.first().ownerId)
            current?.accommodationIds?.forEach { access.propertyAgency(actor, it) }
            SubscriptionConfigurationResult(
                listOfNotNull(current?.result()),
                usage.map { SubscriptionUsageResult(it.id, it.rooms, it.staff) },
            )
        }

    override fun assign(command: AssignSubscriptionCommand) =
        work.execute {
            val actor = access.current()
            access.requirePlanManagement(actor)
            if (command.accommodationIds.isEmpty() || command.accommodationIds.size > 100 ||
                command.accommodationIds.distinct().size != command.accommodationIds.size ||
                (command.subscriptionId == null) != (command.expectedRevision == null)
            ) {
                invalid("Invalid coverage")
            }
            repository.lockCapacity()
            val plan = repository.catalog().singleOrNull { it.code == command.planCode && it.available } ?: missing()
            if (plan.kind != "COMBO") invalid("Select a combo for legacy assignment")
            val usage = command.accommodationIds.sorted().map { access.usage(actor, it) }
            val owner = usage.first().ownerId
            if (usage.any { it.ownerId != owner }) invalid("All properties must have the same Owner")
            // The Owner's one subscription is changed in place; a second one is never created.
            val current = repository.subscriptionOfOwner(owner).requireSeenAs(command.subscriptionId, command.expectedRevision)
            val now = clock.instant().truncatedTo(ChronoUnit.MICROS)
            val term = SubscriptionTerm.of(current, plan.code, emptySet(), command.months, now)
            val subscription =
                OwnerSubscription(
                    current?.id ?: UUID.randomUUID().toString(),
                    owner,
                    plan.code,
                    UUID.randomUUID().toString(),
                    command.accommodationIds.toSet(),
                    command.contractPropertyLimit,
                    command.contractRoomLimit,
                    command.contractStaffLimit,
                    actor.id,
                    now,
                    months = term.months,
                    startsAt = term.startsAt,
                    expiresAt = term.expiresAt,
                )
            subscription.assess(usage, SubscriptionSelections.effective(repository.catalog(), subscription))
            repository.saveSubscription(subscription, current?.revision)
            subscription.result()
        }

    private fun OwnerSubscription.result(): OwnerSubscriptionResult {
        val effective = SubscriptionSelections.effective(repository.catalog(), this)
        return OwnerSubscriptionResult(
            id,
            ownerId,
            planCode,
            revision,
            accommodationIds,
            contractPropertyLimit,
            contractRoomLimit,
            contractStaffLimit,
            updatedAt,
            configured,
            optionCodes,
            months,
            agreedAmount,
            effective.propertyLimit ?: contractPropertyLimit,
            effective.roomLimit ?: contractRoomLimit,
            effective.staffLimit ?: contractStaffLimit,
            startsAt,
            expiresAt,
            optionQuantities,
        )
    }
}
