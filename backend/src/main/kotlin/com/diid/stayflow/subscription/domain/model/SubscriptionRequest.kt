package com.diid.stayflow.subscription.domain.model

import com.diid.stayflow.subscription.domain.exception.conflict
import com.diid.stayflow.subscription.domain.exception.invalid
import java.time.Instant

enum class SubscriptionRequestStatus {
    PENDING_AGENCY,
    FORWARDED_TO_ADMIN,
    ACTIVATED,
    REJECTED,
    CANCELLED,
    ;

    val open get() = this == PENDING_AGENCY || this == FORWARDED_TO_ADMIN
}

/**
 * Owner decision 2026-10-29 (T25): an Owner's "Chốt gói" never changes the subscription. The request always goes to
 * the Agency managing the properties, which collects payment outside StayFlow and forwards or rejects it; only the
 * platform Admin activates (with the agreed amount) or rejects a forwarded request. The Owner can withdraw a request
 * only while the Agency has not forwarded it, because forwarding means payment was taken.
 *
 * Q38 (final): [operation] is what the purchase was when the Owner pressed "Chốt gói", derived from the Owner's one
 * subscription and never chosen: CHANGE says activating it replaces the current plan, so the Agency and the Admin
 * can see that before they take payment or activate.
 */
data class SubscriptionRequest(
    val id: String,
    val ownerId: String,
    val agencyId: String,
    val accommodationIds: Set<String>,
    /** The Owner's subscription the request continues or replaces, with the revision the Owner saw; null for a first purchase. */
    val subscriptionId: String?,
    val subscriptionRevision: String?,
    val operation: SubscriptionOperation,
    val planCode: String,
    val optionCodes: Set<String>,
    /** The months bought: a renewal's follow the current period, a change's start at activation. */
    val months: Int,
    /** The catalog price shown to the Owner when the request was made; the Admin records the agreed amount. */
    val quotedAmount: Long,
    val status: SubscriptionRequestStatus,
    val revision: String,
    val createdBy: String,
    val createdAt: Instant,
    val updatedAt: Instant,
    val forwardedBy: String? = null,
    val forwardedAt: Instant? = null,
    val forwardNote: String? = null,
    val decidedBy: String? = null,
    val decidedAt: Instant? = null,
    val rejectReason: String? = null,
    val agreedAmount: Long? = null,
    val optionQuantities: Map<String, Int> = emptyMap(),
) {
    init {
        SubscriptionSelections.quantities(optionCodes, optionQuantities)
        val forwarded = forwardedBy != null && forwardedAt != null
        val decided = decidedBy != null && decidedAt != null
        if (accommodationIds.isEmpty() || accommodationIds.size > 100 || accommodationIds.any { it.isBlank() } ||
            optionCodes.size > 100 || (subscriptionId == null) != (subscriptionRevision == null) ||
            months !in setOf(1, 3, 6, 12) || (operation == SubscriptionOperation.CHANGE && subscriptionId == null) || quotedAmount < 0 ||
            (forwardedBy == null) != (forwardedAt == null) || (decidedBy == null) != (decidedAt == null) ||
            (forwardNote != null && forwardNote.length !in 1..500) || (rejectReason != null && rejectReason.length !in 1..500) ||
            (status == SubscriptionRequestStatus.ACTIVATED) != (agreedAmount != null) || (agreedAmount != null && agreedAmount < 0) ||
            (status == SubscriptionRequestStatus.REJECTED) != (rejectReason != null) ||
            (status in setOf(SubscriptionRequestStatus.FORWARDED_TO_ADMIN, SubscriptionRequestStatus.ACTIVATED) && !forwarded) ||
            (status in setOf(SubscriptionRequestStatus.PENDING_AGENCY, SubscriptionRequestStatus.FORWARDED_TO_ADMIN)) == decided
        ) {
            invalid("Invalid subscription request")
        }
    }

    fun forward(
        actorId: String,
        note: String?,
        now: Instant,
        revision: String,
    ) = transition(SubscriptionRequestStatus.PENDING_AGENCY).copy(
        status = SubscriptionRequestStatus.FORWARDED_TO_ADMIN,
        forwardedBy = actorId,
        forwardedAt = now,
        forwardNote = note?.trim()?.ifEmpty { null },
        updatedAt = now,
        revision = revision,
    )

    /** The Agency rejects a pending request; the Admin rejects a forwarded one. */
    fun reject(
        byAdmin: Boolean,
        actorId: String,
        reason: String,
        now: Instant,
        revision: String,
    ) = transition(if (byAdmin) SubscriptionRequestStatus.FORWARDED_TO_ADMIN else SubscriptionRequestStatus.PENDING_AGENCY).copy(
        status = SubscriptionRequestStatus.REJECTED,
        decidedBy = actorId,
        decidedAt = now,
        rejectReason = reason.trim().ifEmpty { invalid("A rejection needs a reason") },
        updatedAt = now,
        revision = revision,
    )

    fun cancel(
        actorId: String,
        now: Instant,
        revision: String,
    ) = transition(SubscriptionRequestStatus.PENDING_AGENCY).copy(
        status = SubscriptionRequestStatus.CANCELLED,
        decidedBy = actorId,
        decidedAt = now,
        updatedAt = now,
        revision = revision,
    )

    fun activate(
        actorId: String,
        agreedAmount: Long,
        now: Instant,
        revision: String,
    ) = transition(SubscriptionRequestStatus.FORWARDED_TO_ADMIN).copy(
        status = SubscriptionRequestStatus.ACTIVATED,
        decidedBy = actorId,
        decidedAt = now,
        agreedAmount = agreedAmount,
        updatedAt = now,
        revision = revision,
    )

    private fun transition(required: SubscriptionRequestStatus): SubscriptionRequest {
        if (status != required) conflict("SUBSCRIPTION_REQUEST_STATE", "The request is not $required")
        return this
    }
}
