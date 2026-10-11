package com.diid.stayflow.booking.application.port.inbound

import com.diid.stayflow.booking.application.result.BookingForBillingResult

/**
 * System read for inventory: the booking a guest's stay ([reservationId]) belongs to. No actor, joins the caller's
 * transaction; null when the stay is not in [accommodationId] or no booking holds it.
 */
fun interface ReadReservationBookingUseCase {
    fun execute(
        accommodationId: String,
        reservationId: String,
    ): BookingForBillingResult?
}
