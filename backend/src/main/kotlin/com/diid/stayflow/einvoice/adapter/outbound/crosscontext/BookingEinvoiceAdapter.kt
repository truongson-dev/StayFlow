package com.diid.stayflow.einvoice.adapter.outbound.crosscontext

import com.diid.stayflow.booking.application.port.inbound.ReadBookingForBillingUseCase
import com.diid.stayflow.einvoice.application.port.outbound.EinvoiceBooking
import com.diid.stayflow.einvoice.application.port.outbound.EinvoiceBookings

class BookingEinvoiceAdapter(
    private val bookings: ReadBookingForBillingUseCase,
) : EinvoiceBookings {
    override fun find(
        accommodationId: String,
        bookingId: String,
    ): EinvoiceBooking? =
        einvoiceContext {
            bookings.execute(accommodationId, bookingId)?.let { EinvoiceBooking(it.id, it.code, it.bookerGuestId) }
        }
}
