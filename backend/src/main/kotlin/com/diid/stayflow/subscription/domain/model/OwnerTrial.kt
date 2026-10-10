package com.diid.stayflow.subscription.domain.model

import java.time.Duration
import java.time.Instant

/**
 * Owner decision 2026-10-29 (T25): every Owner gets one free trial of the Business scope, ever. The `TRIAL` plan
 * carries no limits of its own, like a contract plan, so each trial states its limits itself: a new Owner's trial
 * covers its first hotel with the Business room and staff allowance, and the migration's trials for existing Owners
 * cover all their hotels (see `V0_1_11`).
 *
 * The trial is the Owner's one subscription (Q38, final), so a paid plan bought during it replaces it: the trial ends
 * when Admin activates the purchase and the paid months begin then ([SubscriptionTerm]). The trial's remaining days
 * are not carried over. Nothing here knows about that; the trial is simply a subscription with an `expiresAt`.
 */
object OwnerTrial {
    const val PLAN_CODE = "TRIAL"

    /** Recorded as `actorType`: a trial is started by the system, not by an Admin, Agency or the Owner. */
    const val ACTOR_TYPE = "SYSTEM"
    const val UPDATED_BY = OwnerSubscription.SYSTEM_ACTOR
    val LENGTH: Duration = Duration.ofDays(30)

    // The Business allowance at the time of the decision, spelled out because the trial plan has no limits of its own.
    const val PROPERTY_LIMIT = 1
    const val ROOM_LIMIT = 100
    const val STAFF_LIMIT = 50

    /**
     * The trial a new Owner's first hotel starts, or null when the Owner has already had its one trial. [hadTrial] is
     * the Owner's ledger entry, so a later hotel of the same Owner never starts another.
     */
    fun start(
        ownerId: String,
        accommodationId: String,
        hadTrial: Boolean,
        now: Instant,
        id: String,
        revision: String,
    ): OwnerSubscription? =
        if (hadTrial) {
            null
        } else {
            OwnerSubscription(
                id = id,
                ownerId = ownerId,
                planCode = PLAN_CODE,
                revision = revision,
                accommodationIds = setOf(accommodationId),
                contractPropertyLimit = PROPERTY_LIMIT,
                contractRoomLimit = ROOM_LIMIT,
                contractStaffLimit = STAFF_LIMIT,
                updatedBy = UPDATED_BY,
                updatedAt = now,
                configured = true,
                agreedAmount = 0,
                actorType = ACTOR_TYPE,
                startsAt = now,
                expiresAt = now.plus(LENGTH),
            )
        }
}
