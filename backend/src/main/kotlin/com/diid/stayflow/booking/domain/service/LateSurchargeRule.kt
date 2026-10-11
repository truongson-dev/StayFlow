package com.diid.stayflow.booking.domain.service

import com.diid.stayflow.booking.domain.exception.conflict
import com.diid.stayflow.booking.domain.exception.forbidden

/**
 * Pricing's late check-out quote of one room as the checkout charges step sees it. A nightly stay left on past the
 * threshold owes [overdueNights] whole nights besides ([OverdueStay]); [tier] and [amount] are then the lateness after
 * them.
 */
data class LateCheckOutQuote(
    val tier: String,
    val amount: Long,
    val autoApplyToFolio: Boolean,
    val overdueNights: Int = 0,
) {
    companion object {
        private val TIERS = listOf("NONE", "HOURLY", "OVERNIGHT", "HALF_DAY", "FULL_DAY")

        /**
         * The booking's late check-out of its [rooms] leaving together: the highest tier, the sum
         * of their amounts, auto-applied when policy auto-applies every one.
         */
        fun combined(rooms: List<LateCheckOutQuote>): LateCheckOutQuote =
            LateCheckOutQuote(
                rooms.maxByOrNull { TIERS.indexOf(it.tier) }?.tier ?: "NONE",
                rooms.fold(0L) { sum, room -> Math.addExact(sum, maxOf(0, room.amount)) },
                rooms.isNotEmpty() && rooms.all { it.autoApplyToFolio },
            )
    }
}

/** Contract 03 §3 checkout charges: which late check-out surcharge, if any, the folio receives. */
object LateSurchargeRule {
    /**
     * A positive amount is applied when policy auto-applies it or the clerk sent `applyLateSurcharge = true`; without
     * either the clerk must decide first (`BOOKING_LATE_SURCHARGE_CONFIRM_REQUIRED`, `params.amount`). Waiving it takes [mayWaive] (`BOOKING_FORBIDDEN`).
     * Returns the amount to post, 0 for none.
     */
    fun decide(
        quote: LateCheckOutQuote,
        applyLateSurcharge: Boolean?,
        mayWaive: Boolean = true,
    ): Long = decide(listOf(quote), applyLateSurcharge, mayWaive).single()

    /**
     * Every room leaving late owes its own surcharge, capped at its own night (like Mews, a late check-out fee per
     * reservation). The clerk applies or waives the rooms not auto-applied as one decision, so
     * `BOOKING_LATE_SURCHARGE_CONFIRM_REQUIRED` carries their total. Returns the
     * amount to post per quote, in order, 0 for none.
     */
    fun decide(
        quotes: List<LateCheckOutQuote>,
        applyLateSurcharge: Boolean?,
        mayWaive: Boolean = true,
    ): List<Long> {
        val asked = quotes.filter { it.amount > 0 && !it.autoApplyToFolio }
        if (asked.isNotEmpty() && applyLateSurcharge == null) {
            val total = LateCheckOutQuote.combined(asked).amount
            conflict("Confirm the late check-out surcharge", "BOOKING_LATE_SURCHARGE_CONFIRM_REQUIRED", mapOf("amount" to total))
        }
        val apply = applyLateSurcharge != false
        if (asked.isNotEmpty() && !apply && !mayWaive) forbidden("Waiving the late check-out surcharge is not permitted")
        return quotes.map { if (it.amount > 0 && (it.autoApplyToFolio || apply)) it.amount else 0L }
    }
}
