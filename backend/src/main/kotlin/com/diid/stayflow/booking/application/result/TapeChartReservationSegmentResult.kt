package com.diid.stayflow.booking.application.result

import java.time.Instant

/** Native occupancy is visible to calendar readers; opening its record additionally needs Reservation read. */
data class TapeChartReservationSegmentResult(
    val reservationId: String?,
    val code: String?,
    val guestName: String?,
    val guestNameSource: String,
    val roomTypeId: String,
    val checkIn: Instant,
    val checkOut: Instant,
    /** The actual Reservation status; this is never a Booking status. */
    val status: String,
    val roomStatus: String,
    val overdue: Boolean,
    /** False when history begins at a migrated snapshot rather than a verified admission. */
    val historyComplete: Boolean,
)
