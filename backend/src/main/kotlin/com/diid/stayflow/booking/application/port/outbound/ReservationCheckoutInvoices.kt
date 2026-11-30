package com.diid.stayflow.booking.application.port.outbound

fun interface ReservationCheckoutInvoices {
    fun queue(
        accommodationId: String,
        reservationId: String,
        buyerName: String?,
    )
}
