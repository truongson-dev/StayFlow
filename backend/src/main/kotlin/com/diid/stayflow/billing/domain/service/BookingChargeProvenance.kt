package com.diid.stayflow.billing.domain.service

import com.diid.stayflow.billing.domain.model.ChargeRef
import com.diid.stayflow.billing.domain.model.ChargeType
import com.diid.stayflow.billing.domain.model.FolioCharge

/** A Booking owns its commercial sources, not every line carried by the same financial account. */
class BookingChargeProvenance(
    val bookingId: String,
    private val foreignReservationIds: Set<String>,
) {
    fun acceptsReservation(id: String): Boolean = id !in foreignReservationIds

    fun foreignConsumption(line: FolioCharge): Boolean =
        line.originReservationId in foreignReservationIds || reservationRef(line) in foreignReservationIds

    fun price(line: FolioCharge): Boolean =
        !foreignConsumption(line) &&
            when (line.type) {
                ChargeType.ROOM -> line.ref == null || line.ref.type == ChargeRef.BOOKING_ROOM
                ChargeType.DISCOUNT -> line.ref == null
                else -> false
            }

    /** Historical root Booking adjustments had no reference; explicit shared account adjustments stay independent. */
    fun priceAdjustment(line: FolioCharge): Boolean = !foreignConsumption(line) && line.type == ChargeType.ADJUSTMENT && line.ref == null

    fun checkoutExtra(line: FolioCharge): Boolean =
        !foreignConsumption(line) && line.type == ChargeType.EXTRA &&
            line.ref?.type == ChargeRef.CHECKOUT_EXTRA && line.ref.id.startsWith("$bookingId:")

    fun lateSurcharge(line: FolioCharge): Boolean =
        !foreignConsumption(line) && line.type == ChargeType.SURCHARGE &&
            line.ref?.type == ChargeRef.LATE_CHECK_OUT

    fun fee(line: FolioCharge): Boolean {
        if (foreignConsumption(line) || line.type != ChargeType.CANCELLATION_FEE) return false
        val ref = line.ref ?: return true
        return ref.type == ChargeRef.BOOKING_ROOM || ref == ChargeRef(ChargeRef.CANCELLATION, bookingId)
    }

    fun feeWaiver(line: FolioCharge): Boolean =
        !foreignConsumption(line) && line.type == ChargeType.ADJUSTMENT &&
            line.ref?.type == ChargeRef.FEE_WAIVER

    companion object {
        fun reservationRef(line: FolioCharge): String? {
            val ref = line.ref ?: return null
            return when (ref.type) {
                "RESERVATION",
                ChargeRef.BOOKING_ROOM,
                ChargeRef.EARLY_CHECK_IN,
                ChargeRef.LATE_CHECK_OUT,
                ChargeRef.ROOM_LATE_CHECK_OUT,
                -> ref.id

                ChargeRef.ROOM_CHECKOUT_EXTRA -> ref.id.substringBeforeLast(':', missingDelimiterValue = ref.id)

                else -> null
            }
        }
    }
}
