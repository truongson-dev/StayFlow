package com.diid.stayflow.booking.application.port.outbound

import com.diid.stayflow.booking.application.result.BookingForBillingResult

/** Read-only projection of `bookings`, always filtered by accommodation. */
interface BookingForBillingReader {
    fun find(
        accommodationId: String,
        bookingId: String,
    ): BookingForBillingResult?

    /** The booking a check-in attached [reservationId] to, or null for a stay without one. */
    fun findByReservation(
        accommodationId: String,
        reservationId: String,
    ): BookingForBillingResult?
}
