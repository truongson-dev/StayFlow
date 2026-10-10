package com.diid.stayflow.booking.application.service

import com.diid.stayflow.booking.application.port.inbound.ReadBookingForBillingUseCase
import com.diid.stayflow.booking.application.port.outbound.BookingForBillingReader

class ReadBookingForBillingService(
    private val bookings: BookingForBillingReader,
) : ReadBookingForBillingUseCase {
    override fun execute(
        accommodationId: String,
        bookingId: String,
    ) = if (accommodationId.isBlank() || bookingId.isBlank()) null else bookings.find(accommodationId, bookingId)
}
