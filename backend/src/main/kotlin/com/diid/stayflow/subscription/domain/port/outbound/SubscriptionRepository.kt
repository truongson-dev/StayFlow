package com.diid.stayflow.subscription.domain.port.outbound

import com.diid.stayflow.subscription.domain.model.PaymentQr
import com.diid.stayflow.subscription.domain.model.SubscriptionPlan

interface SubscriptionRepository {
    /** Serialize capacity, coverage and plan writes for the caller's transaction, before business row locks. */
    fun lockCapacity()

    fun catalog(): List<SubscriptionPlan>

    fun savePlan(
        plan: SubscriptionPlan,
        expectedVersionId: String?,
        actorId: String,
    )

    fun subscriptions(ownerId: String?): List<com.diid.stayflow.subscription.domain.model.OwnerSubscription>

    fun subscription(id: String): com.diid.stayflow.subscription.domain.model.OwnerSubscription?

    /** The Owner's one subscription (the database allows at most one per Owner), or null before it has any. */
    fun subscriptionOfOwner(ownerId: String): com.diid.stayflow.subscription.domain.model.OwnerSubscription?

    fun subscriptionForProperty(accommodationId: String): com.diid.stayflow.subscription.domain.model.OwnerSubscription?

    /** True only when every write after the seen revision was automatic coverage, with no intervening assignment. */
    fun onlyAutomaticCoverageSince(
        subscriptionId: String,
        revision: String,
    ): Boolean

    fun saveSubscription(
        subscription: com.diid.stayflow.subscription.domain.model.OwnerSubscription,
        expectedRevision: String?,
    )

    /** Whether the Owner has already had its one trial; the ledger outlives the trial subscription's own changes. */
    fun trialGranted(ownerId: String): Boolean

    /** Records the Owner's trial in the same transaction that saves it; an Owner has at most one entry. */
    fun recordTrial(
        ownerId: String,
        subscriptionId: String,
        grantedAt: java.time.Instant,
    )

    /** Unreminded subscriptions whose current period ends in (after, until], soonest first. */
    fun expiringSubscriptions(
        after: java.time.Instant,
        until: java.time.Instant,
        limit: Int,
    ): List<com.diid.stayflow.subscription.domain.model.OwnerSubscription>

    /** Subscriptions whose period ended at or before [now] and whose lock notice has not gone out, oldest first. */
    fun endedSubscriptions(
        now: java.time.Instant,
        limit: Int,
    ): List<com.diid.stayflow.subscription.domain.model.OwnerSubscription>

    /** Marks the lock of the period ended at [expiresAt] announced; false when another run already did or the period changed. */
    fun claimLockNotice(
        subscriptionId: String,
        expiresAt: java.time.Instant,
    ): Boolean

    /** Marks the period ending at [expiresAt] reminded; false when another run already did or the period changed. */
    fun claimExpiryReminder(
        subscriptionId: String,
        expiresAt: java.time.Instant,
    ): Boolean

    fun request(id: String): com.diid.stayflow.subscription.domain.model.SubscriptionRequest?

    /** Newest first; every non-null filter applies, and [accommodationIds] keeps requests wholly inside that set. */
    fun requests(
        ownerId: String?,
        agencyId: String?,
        accommodationIds: Set<String>?,
        status: com.diid.stayflow.subscription.domain.model.SubscriptionRequestStatus?,
        offset: Int,
        limit: Int,
    ): List<com.diid.stayflow.subscription.domain.model.SubscriptionRequest>

    /** Requests belonging to the Agency whose every property is still inside [accommodationIds]. */
    fun requestIds(
        agencyId: String,
        accommodationIds: Set<String>,
    ): Set<String>

    /** Whether an open request already includes one of [accommodationIds]. */
    fun openRequestCovers(accommodationIds: Set<String>): Boolean

    /** Null expectedRevision creates only; an existing request requires the exact revision. */
    fun saveRequest(
        request: com.diid.stayflow.subscription.domain.model.SubscriptionRequest,
        expectedRevision: String?,
    )

    fun qr(scope: String): PaymentQr?

    /** Null expectedRevision creates only; existing records require the exact revision. */
    fun saveQr(
        qr: PaymentQr,
        expectedRevision: String?,
    )

    fun deleteQr(
        scope: String,
        expectedRevision: String,
    )
}
