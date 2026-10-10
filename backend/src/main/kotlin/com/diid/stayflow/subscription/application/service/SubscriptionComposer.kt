package com.diid.stayflow.subscription.application.service

import com.diid.stayflow.subscription.application.command.SelectSubscriptionCommand
import com.diid.stayflow.subscription.application.port.outbound.OwnerProperties
import com.diid.stayflow.subscription.application.port.outbound.SubscriptionAccess
import com.diid.stayflow.subscription.application.port.outbound.SubscriptionActor
import com.diid.stayflow.subscription.application.result.SubscriptionCapacityViolationResult
import com.diid.stayflow.subscription.application.result.SubscriptionQuoteLineResult
import com.diid.stayflow.subscription.application.result.SubscriptionQuoteResult
import com.diid.stayflow.subscription.application.result.SubscriptionReplacedPlanResult
import com.diid.stayflow.subscription.domain.exception.conflict
import com.diid.stayflow.subscription.domain.exception.invalid
import com.diid.stayflow.subscription.domain.exception.missing
import com.diid.stayflow.subscription.domain.model.OwnerSubscription
import com.diid.stayflow.subscription.domain.model.SubscriptionCapacity
import com.diid.stayflow.subscription.domain.model.SubscriptionOperation
import com.diid.stayflow.subscription.domain.model.SubscriptionSelections
import com.diid.stayflow.subscription.domain.model.SubscriptionTerm
import com.diid.stayflow.subscription.domain.port.outbound.SubscriptionRepository
import java.security.MessageDigest
import java.time.Instant
import java.util.UUID

/** A configured subscription ready to save, its previous state, what the purchase is and the quote it was priced with. */
data class ComposedSubscription(
    val previous: OwnerSubscription?,
    val subscription: OwnerSubscription,
    val quote: SubscriptionQuoteResult,
    val operation: SubscriptionOperation,
)

/**
 * The caller must have seen the Owner's one subscription exactly as it is now, or know the Owner has none yet; a
 * subscription that appeared or changed since is a conflict, never a second subscription.
 */
internal fun OwnerSubscription?.requireSeenAs(
    subscriptionId: String?,
    expectedRevision: String?,
): OwnerSubscription? {
    if (this?.id != subscriptionId || this?.revision != expectedRevision) {
        conflict("SUBSCRIPTION_CHANGED", "Subscription changed; reload")
    }
    return this
}

/**
 * The one place a configurator selection becomes a subscription: coverage checks, catalog quote, capacity and the
 * period of [SubscriptionTerm], and that a purchase fills every place of the plan ([SubscriptionCapacity.coverageViolation]).
 * The quote preview, the Admin's direct save, an Owner's request and its activation all
 * compose through it, so they cannot disagree. Callers hold the capacity lock (taken here) for their transaction.
 * The result always continues or replaces the Owner's one subscription (Q38, final); it never adds a second.
 */
class SubscriptionComposer(
    private val access: SubscriptionAccess,
    private val repository: SubscriptionRepository,
    private val ownerProperties: OwnerProperties,
) {
    fun compose(
        actor: SubscriptionActor,
        command: SelectSubscriptionCommand,
        now: Instant,
        preview: Boolean = false,
    ): ComposedSubscription {
        if (command.accommodationIds.isEmpty() || command.accommodationIds.size > 100 ||
            command.accommodationIds.distinct().size != command.accommodationIds.size ||
            (command.subscriptionId == null) != (command.expectedRevision == null)
        ) {
            invalid("Invalid coverage")
        }
        repository.lockCapacity()
        command.accommodationIds.sorted().forEach { access.requireSelection(actor, it) }
        val usage = command.accommodationIds.sorted().map { access.usage(actor, it) }
        val owner = usage.first().ownerId
        if (usage.any { it.ownerId != owner }) invalid("All properties must have the same Owner")
        val previous = repository.subscriptionOfOwner(owner)
        // Check old coverage too: a partially assigned Agency must not take over an Owner's whole subscription.
        previous?.accommodationIds?.sorted()?.forEach { access.requireSelection(actor, it) }
        previous.requireSeenAs(command.subscriptionId, command.expectedRevision)
        val catalog = repository.catalog()
        val selection =
            SubscriptionSelections.quote(
                catalog,
                command.planCode,
                command.optionCodes,
                command.months,
                command.optionQuantities,
            )
        // The price is always the catalog price of the months bought, whether the plan is renewed or replaced.
        val term =
            SubscriptionTerm.of(
                previous,
                selection.planCode,
                selection.optionCodes,
                selection.months,
                now,
                selection.optionQuantities,
            )
        // A change explicitly replaces coverage; a renewal must retain every currently covered hotel.
        if (term.operation == SubscriptionOperation.RENEW && previous != null &&
            !command.accommodationIds.containsAll(previous.accommodationIds)
        ) {
            conflict("SUBSCRIPTION_COVERAGE_REQUIRED", "Existing properties must remain covered")
        }
        val capacity = SubscriptionCapacity.usageOf(owner, usage)
        // Counted from the Owner's own hotels, not from what this actor may select, so a partly assigned Agency cannot lower it.
        val ownedProperties = ownerProperties.count(owner)
        val violations =
            capacity.violations(selection.propertyLimit, selection.roomLimit, selection.staffLimit) +
                listOfNotNull(SubscriptionCapacity.coverageViolation(usage.size, ownedProperties, selection.propertyLimit))
        if (!preview) {
            SubscriptionCapacity.assess(owner, usage, selection.propertyLimit, selection.roomLimit, selection.staffLimit)
            SubscriptionCapacity.requireCoverage(usage.size, ownedProperties, selection.propertyLimit)
        }
        val fingerprint =
            listOf(
                actor.type,
                actor.id,
                owner,
                command.subscriptionId.orEmpty(),
                command.expectedRevision.orEmpty(),
                command.accommodationIds.sorted().joinToString(","),
                term.operation.name,
                selection.planCode,
                selection.optionCodes.sorted().joinToString(","),
                selection.optionQuantities.toSortedMap().toString(),
                selection.months.toString(),
                selection.amount.toString(),
                selection.versions.toSortedMap().toString(),
            ).joinToString("\n")
        val token = MessageDigest.getInstance("SHA-256").digest(fingerprint.toByteArray()).joinToString("") { "%02x".format(it) }
        val subscription =
            OwnerSubscription(
                previous?.id ?: UUID.randomUUID().toString(),
                owner,
                selection.planCode,
                UUID.randomUUID().toString(),
                command.accommodationIds.toSet(),
                null,
                null,
                null,
                actor.id,
                now,
                true,
                selection.optionCodes,
                term.months,
                selection.amount,
                actor.type,
                term.startsAt,
                term.expiresAt,
                selection.optionQuantities,
            )
        val replaced =
            previous?.takeIf { term.operation == SubscriptionOperation.CHANGE }?.let { current ->
                val plan = catalog.singleOrNull { it.code == current.planCode } ?: missing()
                SubscriptionReplacedPlanResult(plan.code, plan.name)
            }
        return ComposedSubscription(
            previous,
            subscription,
            SubscriptionQuoteResult(
                token,
                selection.planCode,
                selection.optionCodes,
                selection.months,
                selection.amount,
                selection.propertyLimit,
                selection.roomLimit,
                selection.staffLimit,
                selection.lines.map { SubscriptionQuoteLineResult(it.code, it.name, it.amount, it.quantity) },
                term.startsAt,
                term.expiresAt,
                replaced,
                selection.optionQuantities,
                violations.map { SubscriptionCapacityViolationResult(it.resource, it.used, it.limit) },
            ),
            term.operation,
        )
    }
}

/** The result of saving a configured subscription, with the limits its quote computed. */
internal fun configuredResult(
    subscription: OwnerSubscription,
    quote: SubscriptionQuoteResult,
) = com.diid.stayflow.subscription.application.result.OwnerSubscriptionResult(
    subscription.id,
    subscription.ownerId,
    subscription.planCode,
    subscription.revision,
    subscription.accommodationIds,
    null,
    null,
    null,
    subscription.updatedAt,
    true,
    subscription.optionCodes,
    subscription.months,
    subscription.agreedAmount,
    quote.propertyLimit,
    quote.roomLimit,
    quote.staffLimit,
    subscription.startsAt,
    subscription.expiresAt,
    subscription.optionQuantities,
)
