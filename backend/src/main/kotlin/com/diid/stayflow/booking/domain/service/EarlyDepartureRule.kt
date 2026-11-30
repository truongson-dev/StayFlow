package com.diid.stayflow.booking.domain.service

import com.diid.stayflow.booking.domain.exception.conflict
import com.diid.stayflow.booking.domain.model.BookingRoom
import java.time.LocalDate

/**
 * The room charge of rooms leaving on [departureDate], before and after their nights are settled to it (B30): [nights]
 * priced dates are dropped (nights added back after an earlier cut count negative), the in-house rooms' price moves
 * from [roomTotal] to [adjustedRoomTotal].
 */
data class DepartureChange(
    val departureDate: LocalDate,
    val nights: Int,
    val roomTotal: Long,
    val adjustedRoomTotal: Long,
) {
    val changed get() = nights != 0 || roomTotal != adjustedRoomTotal

    /** Business columns for `booking_history.detail`. */
    fun detail(): Map<String, Any?> =
        mapOf(
            "departureDate" to departureDate.toString(),
            "nights" to nights,
            "roomTotal" to roomTotal,
            "adjustedRoomTotal" to adjustedRoomTotal,
        )

    companion object {
        fun of(
            departureDate: LocalDate,
            pairs: List<Pair<BookingRoom, BookingRoom>>,
        ) = DepartureChange(
            departureDate,
            pairs.sumOf { (before, after) -> before.pricedDates.size - after.pricedDates.size },
            pairs.fold(0L) { sum, (before, _) -> Math.addExact(sum, before.roomTotal) },
            pairs.fold(0L) { sum, (_, after) -> Math.addExact(sum, after.roomTotal) },
        )
    }
}

/**
 * B30 early departure, like OPERA's: a guest leaving before the booked check-out pays the nights slept, not the unused
 * ones, and no early-departure fee unless the hotel posts one by hand. Re-pricing the stay is shown before it is done.
 */
object EarlyDepartureRule {
    /**
     * Passes when nothing changes or the desk sent `confirmEarlyDeparture = true`; otherwise
     * `BOOKING_EARLY_DEPARTURE_CONFIRM_REQUIRED` with `departureDate`, `nights` and, for a caller allowed to see the
     * folio ([showAmounts], decision I9), `roomTotal` and `adjustedRoomTotal`.
     */
    fun require(
        change: DepartureChange,
        confirmed: Boolean?,
        showAmounts: Boolean,
    ) {
        if (!change.changed || confirmed == true) return
        val amounts =
            if (showAmounts) mapOf("roomTotal" to change.roomTotal, "adjustedRoomTotal" to change.adjustedRoomTotal) else emptyMap()
        conflict(
            "Confirm the room charge of the early departure",
            "BOOKING_EARLY_DEPARTURE_CONFIRM_REQUIRED",
            mapOf("departureDate" to change.departureDate.toString(), "nights" to change.nights) + amounts,
        )
    }
}
