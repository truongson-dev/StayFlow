package com.diid.stayflow.booking

import com.diid.stayflow.booking.domain.model.BookingRoomStatus
import com.diid.stayflow.booking.domain.model.ReservationStayObservation
import com.diid.stayflow.booking.domain.model.reservationTimeline
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertFalse
import org.junit.jupiter.api.Assertions.assertTrue
import org.junit.jupiter.api.Test
import java.time.Instant

class ReservationTimelineTest {
    private val arrival = Instant.parse("2026-03-01T07:00:00Z")
    private val deadline = arrival.plusSeconds(86400)

    @Test fun `extension preserves one room span and the latest accepted deadline`() {
        val spans =
            reservationTimeline(
                listOf(observation(1), observation(2, 3600, expiry = deadline.plusSeconds(86400))),
                arrival.plusSeconds(7200),
            )
        assertEquals(1, spans.size)
        assertEquals(arrival, spans.single().from)
        assertEquals(deadline.plusSeconds(86400), spans.single().until)
        assertFalse(spans.single().overdue)
        assertTrue(spans.single().historyComplete)
    }

    @Test fun `moving out and back splits exact actual room windows`() {
        val spans =
            reservationTimeline(
                listOf(observation(1), observation(2, 3600, room = "room-b"), observation(3, 7200)),
                arrival.plusSeconds(10800),
            )
        assertEquals(listOf("room-a", "room-b", "room-a"), spans.map { it.roomId })
        assertEquals(listOf(arrival, arrival.plusSeconds(3600), arrival.plusSeconds(7200)), spans.map { it.from })
        assertEquals(listOf(arrival.plusSeconds(3600), arrival.plusSeconds(7200), deadline), spans.map { it.until })
        assertEquals(listOf(true, true, false), spans.map { it.movedOut })
    }

    @Test fun `actual checkout ends the final room even when its accepted deadline was later`() {
        val out = arrival.plusSeconds(7200)
        val spans =
            reservationTimeline(
                listOf(observation(1), observation(2, 3600, room = "room-b"), observation(3, 7200, room = "room-b", closed = out)),
                deadline,
            )
        assertEquals(out, spans.last().until)
        assertTrue(spans.all { it.status == BookingRoomStatus.CHECKED_OUT && !it.overdue })
        assertEquals(listOf(true, false), spans.map { it.movedOut })
    }

    @Test fun `overdue retains its accepted deadline rather than silently extending the sale`() {
        val span = reservationTimeline(listOf(observation(1)), deadline.plusSeconds(3600)).single()
        assertTrue(span.overdue)
        assertEquals(deadline, span.until)
        assertTrue(reservationTimeline(listOf(observation(1)), deadline).single().overdue)
    }

    @Test fun `same instant writes choose the last known room without phantom zero length spans`() {
        val spans = reservationTimeline(listOf(observation(2, room = "room-b"), observation(1)), arrival)
        assertEquals(1, spans.size)
        assertEquals("room-b", spans.single().roomId)
        assertEquals(arrival, spans.single().from)
    }

    @Test fun `baseline starts only at its observation and never invents earlier room placement`() {
        val baseline = observation(1, 3600).copy(baseline = true)
        val spans = reservationTimeline(listOf(baseline, observation(2, 7200, room = "room-b")), arrival.plusSeconds(10800))
        assertEquals(arrival.plusSeconds(3600), spans.first().from)
        assertTrue(spans.all { !it.historyComplete })
        assertEquals(arrival.plusSeconds(7200), spans.last().from)
    }

    @Test fun `a closed baseline cannot reconstruct an unknown past room itinerary`() {
        val baseline = observation(1, 7200, closed = arrival.plusSeconds(3600)).copy(baseline = true)
        assertTrue(reservationTimeline(listOf(baseline), deadline).isEmpty())
    }

    @Test fun `key finalization also closes a raw active observation without extending occupancy`() {
        val finalized = observation(2, 3600).copy(finalizedAt = arrival.plusSeconds(3600))
        val span = reservationTimeline(listOf(observation(1), finalized), deadline).single()
        assertEquals(arrival.plusSeconds(3600), span.until)
        assertFalse(span.overdue)
    }

    @Test fun `pending and no-show rows never become admitted room bars`() {
        val pending = observation(1).copy(status = BookingRoomStatus.PENDING, checkedInAt = null)
        val noShow = observation(2, 3600).copy(status = BookingRoomStatus.NO_SHOW, checkedInAt = null)
        assertTrue(reservationTimeline(listOf(pending, noShow), deadline).isEmpty())
        assertTrue(reservationTimeline(emptyList(), deadline).isEmpty())
    }

    private fun observation(
        sequence: Long,
        offset: Long = 0,
        room: String = "room-a",
        expiry: Instant = deadline,
        closed: Instant? = null,
    ) = ReservationStayObservation(
        sequence,
        arrival.plusSeconds(offset),
        false,
        false,
        "NATIVE01",
        room,
        "type-a",
        arrival,
        expiry,
        closed,
        closed,
        if (closed == null) BookingRoomStatus.IN_HOUSE else BookingRoomStatus.CHECKED_OUT,
    )
}
