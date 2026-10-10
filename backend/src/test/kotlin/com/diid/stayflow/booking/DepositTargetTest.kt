package com.diid.stayflow.booking

import com.diid.stayflow.booking.domain.model.Booking
import com.diid.stayflow.booking.domain.model.BookingActorRef
import com.diid.stayflow.booking.domain.model.BookingHoldPolicy
import com.diid.stayflow.booking.domain.model.BookingRoom
import com.diid.stayflow.booking.domain.model.BookingSource
import com.diid.stayflow.booking.domain.model.BookingStatus
import com.diid.stayflow.booking.domain.model.RatePlan
import com.diid.stayflow.booking.domain.service.DepositTarget
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Test
import java.time.Duration
import java.time.Instant
import java.time.LocalTime

class DepositTargetTest {
    private val now = Instant.parse("2026-09-25T03:00:00Z")
    private val booking =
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
            BookingHoldPolicy(30, LocalTime.of(6, 0)),
            BookingActorRef("STAFF", "clerk"),
            now,
        )

    private fun room(
        id: String,
        total: Long,
    ) = BookingRoom.pending(id, booking, "type-1", null, RatePlan.DAY, total, total, emptyList(), now)

    @Test fun `the target is the percent of each room price, added room by room`() {
        assertEquals(375_000, DepositTarget.of(listOf(room("a", 1_000_000), room("b", 500_000)), 25))
    }

    @Test fun `each room rounds half up on its own, so the total matches what the rooms are asked for`() {
        assertEquals(2, DepositTarget.of(listOf(room("a", 2), room("b", 2)), 25))
        assertEquals(1, DepositTarget.of(listOf(room("a", 3)), 25))
    }

    @Test fun `no percent or no room asks for nothing`() {
        assertEquals(0, DepositTarget.of(listOf(room("a", 1_000_000)), 0))
        assertEquals(0, DepositTarget.of(emptyList(), 25))
    }
}
