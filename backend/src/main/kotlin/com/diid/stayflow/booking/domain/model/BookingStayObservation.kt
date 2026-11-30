package com.diid.stayflow.booking.domain.model

import java.time.Instant
import java.time.LocalDate

/** Actual admitted room facts used by reports; the pre-arrival Booking schedule stays unchanged. */
data class BookingStayObservation(
    val status: BookingRoomStatus,
    val checkedInAt: Instant?,
    val expiresAt: Instant?,
    val checkedOutAt: Instant?,
    val ratePlan: RatePlan,
    val pricedDates: List<LocalDate>,
)

data class BookingStayStatistics(
    val firstArrival: Instant,
    val departure: Instant,
    val finalDeparture: Instant?,
    val nights: Int,
)
