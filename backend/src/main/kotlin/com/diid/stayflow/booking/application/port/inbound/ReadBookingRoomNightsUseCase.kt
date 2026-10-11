package com.diid.stayflow.booking.application.port.inbound

import com.diid.stayflow.booking.application.result.BookingRoomNightsResult

/**
 * System read for e-invoices (R7-05): every room of one booking with the nights its folio ROOM line charges, so an
 * invoice can print them as nights at the nightly rate. Empty when the booking is not in [accommodationId]. No actor;
 * joins the caller's transaction.
 */
fun interface ReadBookingRoomNightsUseCase {
    fun execute(
        accommodationId: String,
        bookingId: String,
    ): List<BookingRoomNightsResult>
}
