package com.diid.stayflow.booking

import com.diid.stayflow.booking.domain.exception.ReservationFailure
import com.diid.stayflow.booking.domain.model.Reservation
import com.diid.stayflow.booking.domain.model.ReservationAccommodation
import com.diid.stayflow.booking.domain.model.ReservationRoom
import com.diid.stayflow.booking.domain.model.StayKind
import com.diid.stayflow.booking.domain.service.ReservationPolicy
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertFalse
import org.junit.jupiter.api.Assertions.assertThrows
import org.junit.jupiter.api.Assertions.assertTrue
import org.junit.jupiter.api.Test
import org.junit.jupiter.api.assertThrows
import java.time.Instant

class ReservationInvariantTest {
    private val now = Instant.parse("2026-09-06T10:00:00.500Z")

    @Test fun `codes are eight uppercase alphanumerics and survive stay changes`() {
        val now = Instant.parse("2026-09-12T00:00:00Z")
        val generator =
            com.diid.stayflow.booking.adapter.outbound.security
                .SecureReservationCodeGenerator()
        repeat(100) { assertTrue(generator.generate().matches(Regex("[A-Z0-9]{8}"))) }
        for (bad in listOf("abc12345", "ABC1234", "ABC123456", "ABC-1234")) {
            assertThrows<ReservationFailure> {
                Reservation.register(
                    "r",
                    "room",
                    now.plusSeconds(300),
                    now,
                    code = bad,
                    accommodationId = "hotel",
                    kind = StayKind.GUEST_QR,
                )
            }
        }
        val stay =
            Reservation.register(
                "r",
                "room",
                now.plusSeconds(300),
                now,
                code = "ABC12345",
                accommodationId = "hotel",
                kind = StayKind.GUEST_QR,
            )
        assertEquals(
            stay.code,
            stay
                .applyOccupancy(now)
                .updateExpiry(now.plusSeconds(600), now)
                .close(now)
                .code,
        )
    }

    @Test fun `an open stay moves to another room keeping its identity and occupies the new room again`() {
        val stay =
            Reservation
                .register(
                    "r",
                    "room-1",
                    now.plusSeconds(86_400),
                    now,
                    code = "ABC12345",
                    accommodationId = "hotel",
                    kind = StayKind.GUEST_QR,
                ).applyOccupancy(now)
        val later = now.plusSeconds(3600)
        val moved = stay.moveTo("room-2", later)
        assertEquals(listOf("r", "room-2", "ABC12345", "hotel"), listOf(moved.id, moved.roomId, moved.code, moved.accommodationId))
        assertEquals(stay.expiresAt, moved.expiresAt)
        assertEquals(later, moved.startsAt)
        assertTrue(moved.needsOccupancy(later))
        assertThrows<ReservationFailure> { stay.moveTo("room-1", later) }
        assertThrows<ReservationFailure> { stay.finalizeCheckout(later).moveTo("room-2", later) }
        assertThrows<ReservationFailure> { stay.moveTo("room-2", stay.expiresAt) }
    }

    @Test fun `editable arrival persists and checkout cannot precede it`() {
        val start = now.plusSeconds(3600)
        val reservation =
            Reservation.register(
                "r",
                "room",
                now.plusSeconds(7200),
                now,
                start,
                code = "TEST0001",
                accommodationId = "hotel",
                kind = StayKind.GUEST_QR,
            )
        assertEquals(Instant.parse("2026-09-06T11:00:01Z"), reservation.startsAt)
        assertEquals(reservation.startsAt, reservation.updateExpiry(now.plusSeconds(10800), now).startsAt)
        assertThrows<ReservationFailure> {
            Reservation.register(
                "r",
                "room",
                start,
                now,
                start,
                code = "TEST0001",
                accommodationId = "hotel",
                kind = StayKind.GUEST_QR,
            )
        }
        assertThrows<ReservationFailure> { reservation.updateExpiry(now.plusSeconds(60), now) }
        // Cancelling a future stay revokes it immediately, even before its arrival.
        val closed = reservation.close(now)
        assertEquals(reservation.startsAt, closed.startsAt)
        assertFalse(closed.isActive(now))
        val mapper =
            com.diid.stayflow.booking.adapter.outbound.persistence.mapper
                .ReservationPersistenceMapper()
        assertEquals(reservation, mapper.toDomain(mapper.toEntity(reservation)))
    }

    @Test fun `register and update truncate without extending expiry`() {
        val requested = now.plusSeconds(30).plusNanos(200_000_000)
        val reservation =
            Reservation.register(
                "r",
                "room",
                requested,
                now,
                code = "TEST0001",
                accommodationId = "hotel",
                kind = StayKind.GUEST_QR,
            )
        assertTrue(reservation.needsOccupancy(now))
        assertEquals(Instant.parse("2026-09-06T10:00:30Z"), reservation.expiresAt)
        assertEquals(Instant.parse("2026-09-06T10:01:00Z"), reservation.updateExpiry(now.plusSeconds(60), now).expiresAt)
        assertThrows<ReservationFailure> {
            Reservation.register(
                "r",
                "room",
                now.plusMillis(100),
                now,
                code = "TEST0001",
                accommodationId = "hotel",
                kind = StayKind.GUEST_QR,
            )
        }
    }

    @Test fun `expired reservation cannot be reopened and close is monotonic idempotent`() {
        val reservation =
            Reservation.rehydrate(
                "r",
                "room",
                now.plusSeconds(30),
                code = "TEST0001",
                accommodationId = "hotel",
                kind = StayKind.GUEST_QR,
            )
        val closed = reservation.close(now)
        assertEquals(now, closed.expiresAt)
        assertEquals(closed, closed.close(now.plusSeconds(10)))
        assertThrows<ReservationFailure> { closed.updateExpiry(now.plusSeconds(60), now) }
    }

    @Test fun `an overdue booking stay reopens to the new check-out until it is finalized`() {
        val overdue =
            Reservation.rehydrate(
                "r",
                "room",
                now.minusSeconds(3600),
                now.minusSeconds(86_400),
                code = "TEST0001",
                accommodationId = "hotel",
                kind = StayKind.GUEST_QR,
            )
        assertThrows<ReservationFailure> { overdue.updateExpiry(now.plusSeconds(60), now) }
        assertEquals(Instant.parse("2026-09-06T11:00:00Z"), overdue.extendBookingStay(now.plusSeconds(3600), now).expiresAt)
        assertThrows<ReservationFailure> { overdue.extendBookingStay(now.minusSeconds(1), now) }
        val finalized = overdue.finalizeCheckout(now)
        assertThrows<ReservationFailure> { finalized.extendBookingStay(now.plusSeconds(3600), now) }
    }

    @Test fun `a guest still in house past check-out keeps a renewed access window until the stay is finalized`() {
        val overdue =
            Reservation.rehydrate(
                "r",
                "room",
                now.minusSeconds(3600),
                code = "TEST0001",
                accommodationId = "hotel",
                kind = StayKind.GUEST_QR,
            )
        assertTrue(overdue.overdue(now))
        // Not in house (a stay no booking holds open, a no-show, a cancellation, a reversed check-in): access is over.
        assertEquals(now.minusSeconds(3600), overdue.guestAccessEnd(now, inHouse = false))
        assertThrows<ReservationFailure> { overdue.guestAccessExpiry(now) }
        // REQ-05/CO-05: in house, the window is a lease from now, so the desk can issue a QR for the late guest.
        assertEquals(now.plus(Reservation.OVERSTAY_LEASE), overdue.guestAccessEnd(now, inHouse = true))
        assertEquals(Instant.parse("2026-09-06T10:15:00Z"), overdue.guestAccessExpiry(now, inHouse = true))
        // The actual checkout ends it, whatever Booking still says.
        val finalized = overdue.finalizeCheckout(now)
        assertFalse(finalized.overdue(now))
        assertEquals(now.minusSeconds(3600), finalized.guestAccessEnd(now, inHouse = true))
        assertThrows<ReservationFailure> { finalized.guestAccessExpiry(now, inHouse = true) }
        // A stay within its window keeps its own expiry; only an overdue one gets the lease.
        val open =
            Reservation.rehydrate(
                "o",
                "room",
                now.plusSeconds(7200),
                code = "TEST0002",
                accommodationId = "hotel",
                kind = StayKind.GUEST_QR,
            )
        assertFalse(open.overdue(now))
        assertEquals(now.plusSeconds(7200), open.guestAccessEnd(now, inHouse = true))
    }

    @Test fun `qr rounds existing rows in memory and cannot grant subsecond remainder`() {
        val reservation =
            Reservation.rehydrate(
                "r",
                "room",
                now.plusSeconds(30),
                code = "TEST0001",
                accommodationId = "hotel",
                kind = StayKind.GUEST_QR,
            )
        assertEquals(Instant.parse("2026-09-06T10:00:30Z"), reservation.guestAccessExpiry(now))
        assertEquals(now.plusSeconds(30), reservation.expiresAt)
        assertThrows<ReservationFailure> { reservation.guestAccessExpiry(Instant.parse("2026-09-06T10:00:30.100Z")) }
    }

    @Test fun `occupancy activates at arrival once and marker survives expiry edits`() {
        val start = Instant.parse("2026-09-06T11:00:00Z")
        val stay =
            Reservation.register(
                "r",
                "room",
                start.plusSeconds(3600),
                now,
                start,
                code = "TEST0001",
                accommodationId = "hotel",
                kind = StayKind.GUEST_QR,
            )
        assertFalse(stay.needsOccupancy(start.minusNanos(1)))
        assertTrue(stay.needsOccupancy(start))
        val occupied = stay.applyOccupancy(start)
        assertEquals(start, occupied.occupancyAppliedAt)
        assertFalse(occupied.needsOccupancy(start.plusSeconds(1)))
        assertEquals(start, occupied.updateExpiry(start.plusSeconds(7200), start).occupancyAppliedAt)
        assertThrows<ReservationFailure> { occupied.applyOccupancy(start) }
        assertFalse(stay.needsOccupancy(stay.expiresAt))
        assertFalse(stay.close(now).needsOccupancy(start))
        assertFalse(
            Reservation
                .rehydrate(
                    "legacy",
                    "room",
                    start.plusSeconds(3600),
                    code = "TEST0001",
                    accommodationId = "hotel",
                    kind = StayKind.GUEST_QR,
                ).needsOccupancy(start),
        )
        val mapper =
            com.diid.stayflow.booking.adapter.outbound.persistence.mapper
                .ReservationPersistenceMapper()
        assertEquals(occupied, mapper.toDomain(mapper.toEntity(occupied)))
    }

    @Test fun `scope policy hides foreign rooms but close accepts inactive scope`() {
        val policy = ReservationPolicy()
        val accommodation = ReservationAccommodation("hotel", false)
        val room = ReservationRoom("room", "hotel", false)
        policy.requireScope("hotel", accommodation, room)
        assertThrows<ReservationFailure> { policy.requireAvailable("hotel", accommodation, room) }
        val failure = assertThrows<ReservationFailure> { policy.requireScope("foreign", accommodation, room) }
        assertEquals("RESERVATION_NOT_FOUND", failure.code)
    }
}
