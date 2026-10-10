package com.diid.stayflow.booking.application.service

import com.diid.stayflow.booking.application.port.outbound.ReservationBilling
import com.diid.stayflow.booking.application.port.outbound.ReservationCheckoutInvoices
import com.diid.stayflow.booking.domain.model.BookingRoomStatus
import com.diid.stayflow.booking.domain.port.outbound.BookingRepository

/**
 * Rooms given up can be the last of a group that already left: nobody departs, yet the group's money is over. Its folios
 * that came out even close and get their drafts, as at a departure; one left owing stays open for the desk.
 */
class GivenUpGroup(
    private val bookings: BookingRepository,
    private val billing: ReservationBilling,
    private val invoices: ReservationCheckoutInvoices,
) {
    fun finish(
        scope: BookingScope,
        bookingId: String,
    ) {
        val rows = bookings.rooms(scope.id, listOf(bookingId))
        if (rows.any { it.status.live }) return
        val departed = rows.firstOrNull { it.status == BookingRoomStatus.CHECKED_OUT } ?: return
        billing.finishGroup(scope.id, bookingId)
        invoices.queue(scope.id, departed.id, null)
    }
}
