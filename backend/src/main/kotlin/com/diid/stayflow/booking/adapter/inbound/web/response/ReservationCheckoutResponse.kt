package com.diid.stayflow.booking.adapter.inbound.web.response

data class ReservationCheckoutResponse(
    val reservationId: String,
    val state: String,
    /** Null where an external PMS keeps the stay's money (T11). */
    val folioId: String?,
    val balance: Long?,
    val settlementReservationId: String?,
    val inspectionTaskId: String?,
)
