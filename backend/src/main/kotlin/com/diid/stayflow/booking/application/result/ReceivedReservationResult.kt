package com.diid.stayflow.booking.application.result

data class ReceivedReservationResult(
    val reservation: ReservationResult,
    /** Null where an external PMS keeps the stay's money (T11). */
    val folioId: String?,
    val credential: StayCredentialResult?,
    val idempotent: Boolean = false,
)
