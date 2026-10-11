package com.diid.stayflow.booking.adapter.outbound.crosscontext

import com.diid.stayflow.booking.application.port.outbound.BookingEinvoices
import com.diid.stayflow.einvoice.application.port.inbound.ReadBookingEinvoiceIssuedUseCase

/** Einvoice's view of whether the booking's invoice went past its draft; joins the booking transaction. */
class EinvoiceBookingEinvoicesAdapter(
    private val issued: ReadBookingEinvoiceIssuedUseCase,
) : BookingEinvoices {
    override fun issued(
        accommodationId: String,
        bookingId: String,
    ): Boolean = bookingContext { issued.execute(accommodationId, bookingId) }
}
