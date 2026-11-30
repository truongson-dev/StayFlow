package com.diid.stayflow.einvoice.application.port.inbound

/**
 * System read for booking's reversed check-in: true when the booking has an invoice that went past its draft (exported,
 * reviewed, issuing, waiting on MISA, issued or failed) and is not cancelled. No actor; joins the caller's transaction.
 */
fun interface ReadBookingEinvoiceIssuedUseCase {
    fun execute(
        accommodationId: String,
        bookingId: String,
    ): Boolean
}
