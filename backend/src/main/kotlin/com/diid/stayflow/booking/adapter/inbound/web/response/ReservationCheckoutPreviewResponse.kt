package com.diid.stayflow.booking.adapter.inbound.web.response

data class ReservationCheckoutPreviewResponse(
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
    /** The nights slept past the check-out, which the checkout charges; absent when the stay is on time or not priced. */
    val overdue: OverdueStayResponse?,
    /** Whether this room's departure settles its account, which the desk's checkout screens report as the booking's checkout. */
    val mustSettle: Boolean,
)
