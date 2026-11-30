package com.diid.stayflow.booking.application.result

/** Progress commits before asking for inspection/payment; no guest is vacated until CHECKED_OUT. */
data class ReservationCheckoutResult(
    val reservationId: String,
    val state: String,
    /** Null where an external PMS keeps the stay's money (T11). */
    val folioId: String?,
    val balance: Long?,
    val settlementReservationId: String?,
    val inspectionTaskId: String? = null,
)
