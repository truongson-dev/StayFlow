package com.diid.stayflow.booking.application.result

data class ReservationCheckoutPreviewResult(
    val reservationId: String,
    val state: String,
    /** Null where an external PMS keeps the stay's money (T11). */
    val folioId: String?,
    val balance: Long?,
    val settlementReservationId: String?,
    val inspectionTaskId: String?,
    val inspectionRequired: Boolean,
    val inspectionCompletedAt: java.time.Instant?,
    val reviewNote: String?,
    val reviewedAt: java.time.Instant?,
    val reviewVersion: Long,
    val policyCode: String?,
    val policyParams: Map<String, Any?>,
    val triggerSource: String?,
    /** The nights a stay left on past its booked check-out owes; null when it owes none. */
    val overdue: OverdueStayResult? = null,
    /** Whether this room's departure settles its account: no other room still stays on it (the booking's last room). */
    val mustSettle: Boolean = false,
)
