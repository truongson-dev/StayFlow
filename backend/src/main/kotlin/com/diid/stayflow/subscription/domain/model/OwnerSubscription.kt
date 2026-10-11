package com.diid.stayflow.subscription.domain.model

import com.diid.stayflow.subscription.domain.exception.invalid
import java.time.Duration
import java.time.Instant
import java.time.ZoneId

data class OwnerSubscription(
    val id: String,
    val ownerId: String,
    val planCode: String,
    val revision: String,
    val accommodationIds: Set<String>,
    val contractPropertyLimit: Int?,
    val contractRoomLimit: Int?,
    val contractStaffLimit: Int?,
    val updatedBy: String,
    val updatedAt: Instant,
    val configured: Boolean = false,
    val optionCodes: Set<String> = emptySet(),
    val months: Int = 1,
    val agreedAmount: Long? = null,
    val actorType: String = "ADMIN",
    /** The paid period lasts [months] calendar months from [startsAt]; see [SubscriptionTerm] for when a purchase starts. */
    val startsAt: Instant = updatedAt,
    val expiresAt: Instant = expiry(startsAt, months),
    val optionQuantities: Map<String, Int> = emptyMap(),
) {
    init {
        SubscriptionSelections.quantities(optionCodes, optionQuantities)
        if (months !in setOf(1, 3, 6, 12) || optionCodes.size > 100 ||
            optionCodes.any { !it.matches(Regex("[A-Z][A-Z0-9_]{1,39}")) } ||
            actorType !in setOf("ADMIN", "OWNER", "AGENCY", OwnerTrial.ACTOR_TYPE) || (agreedAmount != null && agreedAmount < 0) ||
            accommodationIds.isEmpty() || accommodationIds.size > 100 || accommodationIds.any { it.isBlank() } ||
            listOf(contractPropertyLimit, contractRoomLimit, contractStaffLimit).count { it == null } !in setOf(0, 3) ||
            listOfNotNull(contractPropertyLimit, contractRoomLimit, contractStaffLimit).any { it !in 1..100000 } ||
            !expiresAt.isAfter(startsAt)
        ) {
            invalid("Invalid subscription coverage")
        }
    }

    fun assess(
        usage: List<SubscriptionPropertyUsage>,
        plan: SubscriptionPlan,
    ) = SubscriptionCapacity.assess(
        ownerId,
        usage,
        if (plan.requiresContract) contractPropertyLimit else plan.propertyLimit,
        if (plan.requiresContract) contractRoomLimit else plan.roomLimit,
        if (plan.requiresContract) contractStaffLimit else plan.staffLimit,
    )

    /** Whether [planCode] with [optionCodes] is the very choice this subscription already holds. */
    fun sameChoice(
        planCode: String,
        optionCodes: Set<String>,
        optionQuantities: Map<String, Int> = emptyMap(),
    ) = this.planCode == planCode &&
        SubscriptionSelections.quantities(this.optionCodes, this.optionQuantities) ==
        SubscriptionSelections.quantities(optionCodes, optionQuantities)

    /**
     * This subscription with a hotel the Owner has just created added to its coverage, or null when [plan]'s property
     * limit is already used: the Owner must then change to a bigger plan. The plan and its period stay as they are.
     */
    fun admitting(
        accommodationId: String,
        plan: SubscriptionPlan,
        now: Instant,
        revision: String,
    ): OwnerSubscription? {
        val limit = if (plan.requiresContract) contractPropertyLimit else plan.propertyLimit
        return if (accommodationId in accommodationIds || limit == null || accommodationIds.size >= limit) {
            null
        } else {
            copy(accommodationIds = accommodationIds + accommodationId, revision = revision, updatedBy = SYSTEM_ACTOR, updatedAt = now)
        }
    }

    /** Locked from the expiry instant itself, exactly like a property without a subscription. */
    fun expired(now: Instant) = !now.isBefore(expiresAt)

    /** The owner-facing reminder window: the last [REMINDER_LEAD] before the lock. */
    fun reminderDue(now: Instant) = !expired(now) && !now.isBefore(expiresAt.minus(REMINDER_LEAD))

    companion object {
        val BUSINESS_ZONE: ZoneId = ZoneId.of("Asia/Ho_Chi_Minh")

        val REMINDER_LEAD: Duration = Duration.ofDays(1)

        /** Recorded as `updatedBy` when StayFlow itself, not a person, changes a subscription. */
        const val SYSTEM_ACTOR = "system"

        /**
         * The single term rule (owner decision 2026-10-29): a new period starts when the current one ends, so an early
         * renewal keeps the remaining days; with no current period, or one already ended, it starts [now].
         */
        fun periodStart(
            current: OwnerSubscription?,
            now: Instant,
        ): Instant = current?.expiresAt?.takeIf { it.isAfter(now) } ?: now

        /** Calendar months in the business time zone: 31 Jan + 1 month is 28/29 Feb at the same time of day. */
        fun expiry(
            startsAt: Instant,
            months: Int,
        ): Instant = startsAt.atZone(BUSINESS_ZONE).plusMonths(months.toLong()).toInstant()
    }
}
