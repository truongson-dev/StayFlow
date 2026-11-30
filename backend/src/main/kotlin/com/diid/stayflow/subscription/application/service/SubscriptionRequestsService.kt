package com.diid.stayflow.subscription.application.service

import com.diid.stayflow.subscription.application.command.ActivateSubscriptionRequestCommand
import com.diid.stayflow.subscription.application.command.ReviewSubscriptionRequestCommand
import com.diid.stayflow.subscription.application.command.SelectSubscriptionCommand
import com.diid.stayflow.subscription.application.port.inbound.SubscriptionRequestsUseCase
import com.diid.stayflow.subscription.application.port.outbound.SubscriptionAccess
import com.diid.stayflow.subscription.application.port.outbound.SubscriptionUnitOfWork
import com.diid.stayflow.subscription.application.result.SubscriptionRequestPage
import com.diid.stayflow.subscription.application.result.SubscriptionRequestResult
import com.diid.stayflow.subscription.domain.exception.conflict
import com.diid.stayflow.subscription.domain.exception.forbidden
import com.diid.stayflow.subscription.domain.exception.invalid
import com.diid.stayflow.subscription.domain.exception.missing
import com.diid.stayflow.subscription.domain.model.SubscriptionOperation
import com.diid.stayflow.subscription.domain.model.SubscriptionRequest
import com.diid.stayflow.subscription.domain.model.SubscriptionRequestEvent
import com.diid.stayflow.subscription.domain.model.SubscriptionRequestStatus
import com.diid.stayflow.subscription.domain.model.SubscriptionSelections
import com.diid.stayflow.subscription.domain.port.outbound.SubscriptionRepository
import java.time.Clock
import java.time.temporal.ChronoUnit
import java.util.UUID

/**
 * Owner decision 2026-10-29 (T25). Every hotel has an Agency, so a request always goes Owner → Agency → Admin; a
 * property without one is an invariant violation and is refused, never routed to the Admin directly.
 */
class SubscriptionRequestsService(
    private val work: SubscriptionUnitOfWork,
    private val access: SubscriptionAccess,
    private val repository: SubscriptionRepository,
    private val composer: SubscriptionComposer,
    private val announcer: SubscriptionRequestAnnouncer,
    private val clock: Clock,
) : SubscriptionRequestsUseCase {
    override fun list(
        status: String?,
        page: Int,
        size: Int,
    ) = work.execute {
        if (page !in 0..10000 || size !in 1..100) invalid("Invalid page")
        val filter =
            status?.let { value ->
                SubscriptionRequestStatus.entries.singleOrNull { it.name == value } ?: invalid("Unknown status")
            }
        val scope = access.requestScope(access.current())
        val rows = repository.requests(scope.ownerId, scope.agencyId, scope.accommodationIds, filter, page * size, size + 1)
        SubscriptionRequestPage(rows.take(size).map { it.result() }, page, size, rows.size > size)
    }

    override fun get(id: String) =
        work.execute {
            val actor = access.current()
            val scope = access.requestScope(actor)
            val request = repository.request(id) ?: missing()
            if (scope.ownerId != null && scope.ownerId != request.ownerId) missing()
            if (actor.type == "AGENCY") access.requireRequestReview(actor, request.agencyId, request.accommodationIds)
            request.result()
        }

    override fun submit(command: SelectSubscriptionCommand) =
        work.execute {
            val actor = access.current()
            if (actor.type != "OWNER") forbidden()
            val now = now()
            val composed = composer.compose(actor, command, now)
            if (command.expectedQuote == null || command.expectedQuote != composed.quote.token) {
                conflict("SUBSCRIPTION_QUOTE_CHANGED", "Configuration or price changed; review the new quote")
            }
            val agencies = command.accommodationIds.map { access.propertyAgency(actor, it) }.toSet()
            if (null in agencies) conflict("SUBSCRIPTION_AGENCY_REQUIRED", "A property has no managing Agency")
            val agency =
                agencies.singleOrNull() ?: conflict("SUBSCRIPTION_AGENCY_MISMATCH", "The properties are managed by different Agencies")
            val covered = command.accommodationIds.toSet() + (composed.previous?.accommodationIds ?: emptySet())
            if (repository.openRequestCovers(covered)) {
                conflict("SUBSCRIPTION_REQUEST_OPEN", "A request for these properties is already open")
            }
            val request =
                SubscriptionRequest(
                    UUID.randomUUID().toString(),
                    composed.subscription.ownerId,
                    requireNotNull(agency),
                    command.accommodationIds.toSet(),
                    composed.previous?.id,
                    composed.previous?.revision,
                    composed.operation,
                    composed.quote.planCode,
                    composed.quote.optionCodes,
                    composed.quote.months,
                    composed.quote.amount,
                    SubscriptionRequestStatus.PENDING_AGENCY,
                    UUID.randomUUID().toString(),
                    actor.id,
                    now,
                    now,
                    optionQuantities = composed.quote.optionQuantities,
                )
            repository.saveRequest(request, null)
            announcer.announce(SubscriptionRequestEvent.SUBMITTED, request)
            request.result()
        }

    override fun cancel(command: ReviewSubscriptionRequestCommand) =
        work.execute {
            val actor = access.current()
            val request = load(command)
            if (actor.type != "OWNER" || actor.id != request.ownerId) missing()
            save(
                request.current(command.expectedRevision).cancel(actor.id, now(), UUID.randomUUID().toString()),
                command,
                SubscriptionRequestEvent.CANCELLED,
            )
        }

    override fun forward(command: ReviewSubscriptionRequestCommand) =
        work.execute {
            val actor = access.current()
            val request = load(command)
            access.requireRequestReview(actor, request.agencyId, request.accommodationIds)
            save(
                request.current(command.expectedRevision).forward(actor.id, command.text, now(), UUID.randomUUID().toString()),
                command,
                SubscriptionRequestEvent.FORWARDED,
            )
        }

    override fun reject(command: ReviewSubscriptionRequestCommand) =
        work.execute {
            val actor = access.current()
            val request = load(command)
            val admin = actor.type == "ADMIN"
            if (admin) {
                access.requirePlanManagement(actor)
            } else {
                access.requireRequestReview(actor, request.agencyId, request.accommodationIds)
            }
            save(
                request
                    .current(
                        command.expectedRevision,
                    ).reject(admin, actor.id, command.text.orEmpty(), now(), UUID.randomUUID().toString()),
                command,
                SubscriptionRequestEvent.REJECTED,
                admin,
            )
        }

    override fun activate(command: ActivateSubscriptionRequestCommand) =
        work.execute {
            val actor = access.current()
            access.requirePlanManagement(actor)
            val now = now()
            val request = repository.request(command.requestId) ?: missing()
            val activated =
                request
                    .current(
                        command.expectedRevision,
                    ).activate(actor.id, command.agreedAmount, now, UUID.randomUUID().toString())
            repository.lockCapacity()
            val current = repository.subscriptionOfOwner(request.ownerId)
            if (current?.id != request.subscriptionId ||
                (
                    current != null && current.revision != request.subscriptionRevision &&
                        !repository.onlyAutomaticCoverageSince(current.id, requireNotNull(request.subscriptionRevision))
                )
            ) {
                conflict("SUBSCRIPTION_CHANGED", "Subscription changed; reload")
            }
            val coverage =
                request.accommodationIds +
                    if (request.operation == SubscriptionOperation.RENEW) current?.accommodationIds.orEmpty() else emptySet()
            val usage = coverage.map { access.usage(actor, it) }
            if (usage.any { it.ownerId != request.ownerId }) {
                conflict("SUBSCRIPTION_CHANGED", "Property ownership changed; review the request")
            }
            if (coverage.any { access.propertyAgency(actor, it) != request.agencyId }) {
                conflict("SUBSCRIPTION_AGENCY_MISMATCH", "The managing Agency changed; review the request")
            }
            // Recompose against current ownership, coverage, capacity and catalog under the same transaction lock.
            // A replaced plan, a trial included, ends here and the new one starts now at its full catalog price.
            val composed =
                composer.compose(
                    actor,
                    SelectSubscriptionCommand(
                        request.subscriptionId,
                        current?.revision,
                        request.planCode,
                        SubscriptionSelections.selectedOptions(repository.catalog(), request.planCode, request.optionCodes).sorted(),
                        coverage.sorted(),
                        request.months,
                        optionQuantities = request.optionQuantities,
                    ),
                    now,
                )
            val subscription = composed.subscription.copy(agreedAmount = command.agreedAmount)
            repository.saveSubscription(subscription, current?.revision)
            repository.saveRequest(activated, command.expectedRevision)
            announcer.announce(SubscriptionRequestEvent.ACTIVATED, activated)
            configuredResult(subscription, composed.quote)
        }

    private fun load(command: ReviewSubscriptionRequestCommand) = repository.request(command.requestId) ?: missing()

    /** After the access check, so a caller who may not see the request learns nothing about its state. */
    private fun SubscriptionRequest.current(expectedRevision: String) =
        also { if (revision != expectedRevision) conflict("SUBSCRIPTION_REQUEST_CHANGED", "Request changed; reload") }

    private fun save(
        request: SubscriptionRequest,
        command: ReviewSubscriptionRequestCommand,
        event: SubscriptionRequestEvent,
        byAdmin: Boolean = false,
    ): SubscriptionRequestResult {
        repository.saveRequest(request, command.expectedRevision)
        announcer.announce(event, request, byAdmin)
        return request.result()
    }

    private fun now() = clock.instant().truncatedTo(ChronoUnit.MICROS)

    private fun SubscriptionRequest.result() =
        SubscriptionRequestResult(
            id,
            ownerId,
            agencyId,
            accommodationIds,
            subscriptionId,
            operation.name,
            planCode,
            optionCodes,
            months,
            quotedAmount,
            status.name,
            revision,
            createdAt,
            updatedAt,
            forwardedAt,
            forwardNote,
            decidedAt,
            rejectReason,
            agreedAmount,
            optionQuantities,
        )
}
