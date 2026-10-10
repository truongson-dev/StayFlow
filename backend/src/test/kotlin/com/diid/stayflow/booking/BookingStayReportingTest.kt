package com.diid.stayflow.booking

import com.diid.stayflow.booking.domain.model.BookingAccommodation
import com.diid.stayflow.booking.domain.model.BookingRoomStatus
import com.diid.stayflow.booking.domain.model.BookingStayObservation
import com.diid.stayflow.booking.domain.model.RatePlan
import com.diid.stayflow.booking.domain.service.BookingStayReporting
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertNull
import org.junit.jupiter.api.Test
import java.time.Instant
import java.time.LocalDate
import java.time.ZoneId

class BookingStayReportingTest {
    private val hotel = BookingAccommodation("hotel", ZoneId.of("Asia/Ho_Chi_Minh"), true)
    private val arrival = Instant.parse("2026-10-21T07:00:00Z")
    private val scheduled = Instant.parse("2026-10-24T05:00:00Z")

    private fun room(
        status: BookingRoomStatus = BookingRoomStatus.IN_HOUSE,
        start: Instant? = arrival,
        expiry: Instant? = scheduled,
        departed: Instant? = null,
        dates: List<LocalDate> = emptyList(),
        plan: RatePlan = RatePlan.DAY,
    ) = BookingStayObservation(status, start, expiry, departed, plan, dates)

    private fun summarize(vararg rooms: BookingStayObservation) = BookingStayReporting.summarize(rooms.toList(), scheduled, hotel)

    @Test fun `pre-arrival schedule remains authoritative before any room is admitted`() {
        assertNull(summarize(room(BookingRoomStatus.PENDING, start = null)))
    }

    @Test fun `early departure uses accepted one-night quote and actual departure without changing original schedule`() {
        val actualOut = arrival.plusSeconds(86_000)
        val result =
            requireNotNull(
                summarize(
                    room(
                        BookingRoomStatus.CHECKED_OUT,
                        expiry = actualOut,
                        departed = actualOut,
                        dates = listOf(LocalDate.parse("2026-10-21")),
                    ),
                ),
            )
        assertEquals(1, result.nights)
        assertEquals(actualOut, result.departure)
        assertEquals(actualOut, result.finalDeparture)
        assertEquals(Instant.parse("2026-10-24T05:00:00Z"), scheduled)
    }

    @Test fun `extension moves forecast departure to accepted room deadline and retains all priced nights`() {
        val extended = scheduled.plusSeconds(2 * 86400)
        val result = requireNotNull(summarize(room(expiry = extended, dates = (0L..4L).map { LocalDate.parse("2026-10-21").plusDays(it) })))
        assertEquals(extended, result.departure)
        assertNull(result.finalDeparture)
        assertEquals(5, result.nights)
    }

    @Test fun `group departure follows last active room rather than first room that left`() {
        val left = arrival.plusSeconds(3600)
        val extended = scheduled.plusSeconds(86400)
        val result = requireNotNull(summarize(room(BookingRoomStatus.CHECKED_OUT, departed = left), room(expiry = extended)))
        assertEquals(extended, result.departure)
        assertNull(result.finalDeparture)
    }

    @Test fun `group final departure is the last actual checkout once every room has left`() {
        val first = arrival.plusSeconds(3600)
        val last = arrival.plusSeconds(7200)
        val result =
            requireNotNull(
                summarize(
                    room(BookingRoomStatus.CHECKED_OUT, departed = first),
                    room(BookingRoomStatus.CHECKED_OUT, departed = last),
                ),
            )
        assertEquals(last, result.departure)
        assertEquals(last, result.finalDeparture)
    }

    @Test fun `pending room retains original departure forecast but does not inflate guest nights already admitted`() {
        val out = arrival.plusSeconds(3600)
        val result =
            requireNotNull(
                summarize(
                    room(
                        BookingRoomStatus.CHECKED_OUT,
                        expiry = out,
                        departed = out,
                        dates = listOf(LocalDate.parse("2026-10-21")),
                    ),
                    room(BookingRoomStatus.PENDING, start = null),
                ),
            )
        assertEquals(scheduled, result.departure)
        assertNull(result.finalDeparture)
        assertEquals(1, result.nights)
    }

    @Test fun `cancelled and no-show rooms do not delay final departure of the actual group`() {
        val out = arrival.plusSeconds(3600)
        val result =
            requireNotNull(
                summarize(
                    room(BookingRoomStatus.CHECKED_OUT, departed = out),
                    room(BookingRoomStatus.CANCELLED, start = null),
                    room(BookingRoomStatus.NO_SHOW, start = null),
                ),
            )
        assertEquals(out, result.finalDeparture)
    }

    @Test fun `group arrival remains the first admitted room when later rooms arrive separately`() {
        val result = requireNotNull(summarize(room(start = arrival.plusSeconds(3600)), room(start = arrival)))
        assertEquals(arrival, result.firstArrival)
    }

    @Test fun `hour stays have zero overnight nights even when they cross midnight`() {
        val result = requireNotNull(summarize(room(plan = RatePlan.HOUR, dates = listOf(LocalDate.parse("2026-10-21")))))
        assertEquals(0, result.nights)
    }

    @Test fun `staggered group rooms count each accepted business night once across their actual windows`() {
        val firstDate = LocalDate.parse("2026-10-21")
        val first = room(dates = listOf(firstDate, firstDate.plusDays(1)))
        val later = room(start = arrival.plusSeconds(86400), dates = listOf(firstDate.plusDays(1), firstDate.plusDays(2)))
        assertEquals(3, requireNotNull(summarize(first, later)).nights)
        assertEquals(2, requireNotNull(summarize(first, first)).nights)
    }

    @Test fun `legacy admitted rows without nightly quote fall back to their accepted room window`() {
        val result = requireNotNull(summarize(room(expiry = scheduled.plusSeconds(86400))))
        assertEquals(4, result.nights)
    }
}
