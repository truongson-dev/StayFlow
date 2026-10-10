package com.diid.stayflow.booking

import com.diid.stayflow.booking.domain.exception.BookingFailure
import com.diid.stayflow.booking.domain.model.Booking
import com.diid.stayflow.booking.domain.model.BookingAccommodation
import com.diid.stayflow.booking.domain.model.BookingActorRef
import com.diid.stayflow.booking.domain.model.BookingHoldPolicy
import com.diid.stayflow.booking.domain.model.BookingRoom
import com.diid.stayflow.booking.domain.model.BookingRoomStatus
import com.diid.stayflow.booking.domain.model.BookingSource
import com.diid.stayflow.booking.domain.model.BookingStatus
import com.diid.stayflow.booking.domain.model.RatePlan
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertFalse
import org.junit.jupiter.api.Assertions.assertThrows
import org.junit.jupiter.api.Assertions.assertTrue
import org.junit.jupiter.api.Test
import org.junit.jupiter.api.function.Executable
import java.time.Duration
import java.time.Instant
import java.time.LocalTime
import java.time.ZoneId

/** When a room nobody arrived in turns no-show. */
class BookingNoShowDomainTest {
    // 03:00Z is 10:00 in Ho Chi Minh City on 2026-09-25.
    private val now = Instant.parse("2026-09-25T03:00:00Z")
    private val hotel = BookingAccommodation("hotel-a", ZoneId.of("Asia/Ho_Chi_Minh"), native = true)
    private val actor = BookingActorRef("STAFF", "clerk")
    private val policy = BookingHoldPolicy(30, LocalTime.of(6, 0))

    private fun booking() =
        Booking.create(
            "b-1",
            "hotel-a",
            "BK26-0001",
            "guest-1",
            BookingSource.DIRECT,
            BookingStatus.CONFIRMED,
            now,
            now.plus(Duration.ofDays(2)),
            null,
            null,
            policy,
            actor,
            now,
        )

    private fun row(booking: Booking) =
        BookingRoom.pending("br-1", booking, "type-1", null, RatePlan.DAY, 1_000_000, 1_000_000, emptyList(), now)

    @Test fun `rooms of a checked-in booking still pending are no-shows once the arrival's business day closes`() {
        val checkedIn = booking().checkIn(now, hotel)
        // Business date 2026-09-25 closes 2026-09-26 06:00 local.
        val due = Instant.parse("2026-09-25T23:00:00Z")
        assertFalse(checkedIn.pendingRoomsNoShowDue(due.minusSeconds(1), hotel, policy))
        assertTrue(checkedIn.pendingRoomsNoShowDue(due, hotel, policy))
        // A booking nobody checked in to is a whole no-show instead.
        assertFalse(booking().pendingRoomsNoShowDue(due, hotel, policy))
        assertEquals("BOOKING_INVALID_STATE", fails { checkedIn.markPendingRoomsNoShow(due.minusSeconds(1), hotel, policy) }.code)
        val marked = checkedIn.markPendingRoomsNoShow(due, hotel, policy)
        assertEquals(BookingStatus.CHECKED_IN, marked.status)
        assertEquals(checkedIn.version + 1, marked.version)
    }

    @Test fun `a no-show row gives its room back and is not sold`() {
        val pending = row(booking())
        val noShow = pending.noShow(now)
        assertEquals(BookingRoomStatus.NO_SHOW, noShow.status)
        assertFalse(noShow.status.live)
        assertFalse(noShow.status.charged)
        assertFalse(BookingRoomStatus.CANCELLED.charged)
        assertTrue(BookingRoomStatus.CHECKED_OUT.charged)
        assertEquals("BOOKING_INVALID_STATE", fails { noShow.noShow(now) }.code)
        assertEquals("BOOKING_INVALID_STATE", fails { pending.checkIn("r101", "res-1", now).noShow(now) }.code)
    }

    private fun fails(block: () -> Unit): BookingFailure = assertThrows(BookingFailure::class.java, Executable(block))
}
