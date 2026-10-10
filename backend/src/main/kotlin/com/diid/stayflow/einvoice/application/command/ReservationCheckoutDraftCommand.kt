package com.diid.stayflow.einvoice.application.command

/** A departed stay selects its real settlement scope; the commercial Booking is optional. */
data class ReservationCheckoutDraftCommand(
    val accommodationId: String,
    val reservationId: String,
    val buyerName: String? = null,
)
