package com.diid.stayflow.einvoice.application.port.outbound

/** One folio: one invoice. It does not matter whether the stay originated in a Booking. */
data class EinvoiceFinancialScope(
    val folioId: String,
    val bookingId: String?,
    val folio: EinvoiceFolio,
    val checkoutComplete: Boolean,
)

interface EinvoiceFinancialScopes {
    fun read(
        accommodationId: String,
        folioId: String,
    ): EinvoiceFinancialScope

    /** The folios of a stay: one, or two when the group pays services by room. */
    fun forReservation(
        accommodationId: String,
        reservationId: String,
    ): List<EinvoiceFinancialScope>

    /** The booking's only folio; a booking that holds several refuses, so the caller names one. */
    fun forBooking(
        accommodationId: String,
        bookingId: String,
    ): EinvoiceFinancialScope

    fun ofBooking(
        accommodationId: String,
        bookingId: String,
    ): List<EinvoiceFinancialScope>
}
