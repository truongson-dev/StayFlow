package com.diid.stayflow.booking.application.service

import com.diid.stayflow.booking.application.port.inbound.ReadReservationBookingUseCase
import com.diid.stayflow.booking.application.port.outbound.BookingForBillingReader

class ReadReservationBookingService(
    private val bookings: BookingForBillingReader,
) : ReadReservationBookingUseCase {
    override fun execute(
        accommodationId: String,
        reservationId: String,
    ) = if (accommodationId.isBlank() || reservationId.isBlank()) null else bookings.findByReservation(accommodationId, reservationId)
}
