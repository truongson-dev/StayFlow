package com.diid.stayflow.booking.application.service

import com.diid.stayflow.booking.application.port.outbound.BookingGuestCash
import com.diid.stayflow.booking.application.port.outbound.BookingOpenOrders
import com.diid.stayflow.booking.domain.exception.conflict

/**
 * What must be settled before guests leave, shared by the checkout workflow (key and finalize, the whole booking) and
 * the check-out of one room (B81, only the orders of that room's stay):
 *
 * ```text
 * open orders (NEW / PREPARING) ─► BOOKING_CHECKOUT_OPEN_ROOM_ORDERS (count, orderCodes)
 * guest order cash a housekeeper still holds ─► BOOKING_CHECKOUT_CASH_PENDING (amount, staffNames)
 * ```
 */
class CheckoutGuards(
    private val guestCash: BookingGuestCash,
    private val openOrders: BookingOpenOrders,
) {
    /** Both guards for the booking, or for the stay [reservationId] of it when one room leaves alone. */
    fun require(
        scope: BookingScope,
        bookingId: String?,
        reservationId: String? = null,
    ) {
        requireNoOpenOrders(scope, bookingId, reservationId)
        requireNoPendingCash(scope, bookingId, reservationId)
    }

    /**
     * An order of the booking neither served nor cancelled still charges its folio when served, and Inventory refuses to
     * serve it once the booking is checked out; so the key cannot come back nor the booking check out until reception
     * delivers or cancels it (`BOOKING_CHECKOUT_OPEN_ROOM_ORDERS` with how many and their codes): like OPERA, which checks
     * a guest out only once every folio window is settled, the folio must hold every charge first. A room leaving alone
     * waits only for its own guest's orders: the booking's other orders still reach the open folio.
     */
    private fun requireNoOpenOrders(
        scope: BookingScope,
        bookingId: String?,
        reservationId: String?,
    ) {
        val codes = openOrders.codes(scope.id, bookingId, reservationId)
        if (codes.isEmpty()) return
        conflict(
            "Deliver or cancel the booking's open service orders before checkout",
            "BOOKING_CHECKOUT_OPEN_ROOM_ORDERS",
            mapOf("count" to codes.size, "orderCodes" to codes.joinToString(", ")),
        )
    }

    /**
     * Cash a housekeeper took for a guest order is not on the folio until reception receives it, so the key cannot
     * come back nor the booking (or the room) check out before then (`BOOKING_CHECKOUT_CASH_PENDING` with the total and
     * who holds it).
     */
    private fun requireNoPendingCash(
        scope: BookingScope,
        bookingId: String?,
        reservationId: String?,
    ) {
        val pending = guestCash.pending(scope.id, bookingId, reservationId)
        if (pending.isEmpty()) return
        conflict(
            "Receive the guest order cash housekeepers hold before checkout",
            "BOOKING_CHECKOUT_CASH_PENDING",
            mapOf(
                "amount" to pending.sumOf { it.amount },
                "staffNames" to pending.mapNotNull { it.staffName }.distinct().joinToString(", "),
            ),
        )
    }
}
