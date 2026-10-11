package com.diid.stayflow.booking.domain.service

import com.diid.stayflow.booking.domain.exception.conflict
import com.diid.stayflow.booking.domain.exception.forbidden
import java.time.Instant

/**
 * Pricing's early check-in quote for a room checking in now: [scheduledCheckIn] is the time the surcharge runs from
 * (the `stay.check_in_out` check-in of the arrival date for a DAY stay), [earlyMinutes] how early the guest is.
 */
data class EarlyCheckInQuote(
    val tier: String,
    val scheduledCheckIn: Instant,
    val earlyMinutes: Long,
    val amount: Long,
    val autoApplyToFolio: Boolean,
)

/**
 * Contract 03 §3 check-in: which early check-in surcharge, if any, the folio receives. It mirrors
 * [LateSurchargeRule]: a positive amount is applied when policy auto-applies it or the clerk sent
 * `applyEarlySurcharge = true`; without either the clerk must decide first (`BOOKING_EARLY_SURCHARGE_CONFIRM_REQUIRED`
 * with `params.amount`, `params.scheduledCheckIn` and `params.earlyMinutes`, so the prompt can say what it is for).
 * Waiving it takes [mayWaive] (`BOOKING_FORBIDDEN`). Returns the amount to post, 0 for none.
 */
object EarlySurchargeRule {
    fun decide(
        quote: EarlyCheckInQuote,
        applyEarlySurcharge: Boolean?,
        mayWaive: Boolean,
    ): Long {
        if (quote.amount <= 0) return 0
        if (quote.autoApplyToFolio || applyEarlySurcharge == true) return quote.amount
        if (applyEarlySurcharge == false) return if (mayWaive) 0 else forbidden("Waiving the early check-in surcharge is not permitted")
        conflict(
            "Confirm the early check-in surcharge",
            CONFIRM_REQUIRED,
            mapOf(
                AMOUNT to quote.amount,
                SCHEDULED_CHECK_IN to quote.scheduledCheckIn.toString(),
                EARLY_MINUTES to quote.earlyMinutes,
            ),
        )
    }

    const val CONFIRM_REQUIRED = "BOOKING_EARLY_SURCHARGE_CONFIRM_REQUIRED"
    const val AMOUNT = "amount"
    const val SCHEDULED_CHECK_IN = "scheduledCheckIn"
    const val EARLY_MINUTES = "earlyMinutes"
}
