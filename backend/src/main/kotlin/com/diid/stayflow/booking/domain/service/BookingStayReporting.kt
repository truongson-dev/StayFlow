package com.diid.stayflow.booking.domain.service

import com.diid.stayflow.booking.domain.model.BookingAccommodation
import com.diid.stayflow.booking.domain.model.BookingRoomStatus
import com.diid.stayflow.booking.domain.model.BookingStayObservation
import com.diid.stayflow.booking.domain.model.BookingStayStatistics
import com.diid.stayflow.booking.domain.model.RatePlan
import java.time.Instant
import java.time.temporal.ChronoUnit

/** Keeps one group arrival/departure while admitted room windows own the actual stay facts. */
object BookingStayReporting {
    fun summarize(
        rooms: List<BookingStayObservation>,
        scheduledDeparture: Instant,
        accommodation: BookingAccommodation,
    ): BookingStayStatistics? {
        val admitted =
            rooms.filter {
                it.checkedInAt != null &&
                    it.status in setOf(BookingRoomStatus.IN_HOUSE, BookingRoomStatus.CHECKED_OUT)
            }
        if (admitted.isEmpty()) return null
        val future = rooms.filter { it.status == BookingRoomStatus.PENDING || it.status == BookingRoomStatus.IN_HOUSE }
        val departures =
            admitted.mapNotNull { room ->
                if (room.status == BookingRoomStatus.CHECKED_OUT) {
                    room.checkedOutAt ?: room.expiresAt
                } else {
                    room.expiresAt ?: scheduledDeparture
                }
            } + future.filter { it.status == BookingRoomStatus.PENDING }.map { scheduledDeparture }
        val finalDeparture = departures.maxOrNull()?.takeIf { future.isEmpty() }
        // One group night per accepted business date, regardless of how many group rooms host that date.
        val nights =
            admitted
                .flatMap { room ->
                    if (room.ratePlan == RatePlan.HOUR) {
                        emptyList()
                    } else if (room.pricedDates.isNotEmpty()) {
                        room.pricedDates
                    } else {
                        val first = accommodation.dateOf(requireNotNull(room.checkedInAt))
                        val count =
                            maxOf(
                                1L,
                                ChronoUnit.DAYS.between(
                                    first,
                                    accommodation.dateOf(room.expiresAt ?: room.checkedOutAt ?: scheduledDeparture),
                                ),
                            )
                        (0L until count).map(first::plusDays)
                    }
                }.distinct()
                .size
        return BookingStayStatistics(
            admitted.minOf { requireNotNull(it.checkedInAt) },
            departures.maxOrNull() ?: scheduledDeparture,
            finalDeparture,
            nights,
        )
    }
}
