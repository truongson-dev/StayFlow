package com.diid.stayflow.billing.domain.model

import java.time.LocalDate

/**
 * Pre-VAT sum and VAT of the lines of one [type] a booking's folio received on business date [postedOn]; [feeWaiver]
 * marks the ADJUSTMENT lines that waive no-show and cancellation fees, summed apart from manual adjustments.
 */
data class PostedChargeSum(
    val bookingId: String?,
    val postedOn: LocalDate,
    val type: ChargeType,
    val amount: Long,
    val vat: Long,
    val feeWaiver: Boolean = false,
    val reservationId: String? = null,
)

/** A booking folio's ROOM and DISCOUNT lines (pre-VAT; [discount] ≤ 0) with the VAT on each. */
data class RoomChargeSum(
    val bookingId: String?,
    val room: Long,
    val roomVat: Long,
    val discount: Long,
    val discountVat: Long,
    val reservationId: String? = null,
)
