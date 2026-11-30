package com.diid.stayflow.booking.adapter.inbound.web.response

data class ReceivedReservationResponse(
    val reservation: ReservationResponse,
    /** Null where an external PMS keeps the stay's money (T11). */
    val folioId: String?,
    val guestCredential: ReservationQrResponse?,
    val idempotent: Boolean,
)
