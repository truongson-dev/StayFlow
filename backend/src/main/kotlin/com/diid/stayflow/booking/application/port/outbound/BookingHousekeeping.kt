package com.diid.stayflow.booking.application.port.outbound

import com.diid.stayflow.booking.domain.model.BookingJobCandidate
import com.diid.stayflow.booking.domain.model.BookingJobCursor
import java.time.Instant
import java.time.ZoneId

/** Booking-owned candidate projection; each candidate is rechecked under its booking lock. */
fun interface BookingHousekeepingCandidates {
    fun scan(
        now: Instant,
        after: BookingJobCursor?,
        limit: Int,
    ): List<BookingJobCandidate>
}

data class HousekeepingStay(
    val accommodationId: String,
    val reservationId: String,
    val roomId: String,
    val roomEnteredAt: Instant,
    val expectedCheckoutAt: Instant,
    val zone: ZoneId,
)

/** Task's scheduled work, called inside the booking transaction. */
fun interface BookingHousekeepingTasks {
    fun create(stay: HousekeepingStay): Boolean
}
