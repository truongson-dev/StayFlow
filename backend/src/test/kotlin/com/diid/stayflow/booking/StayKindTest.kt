package com.diid.stayflow.booking

import com.diid.stayflow.booking.domain.exception.BookingFailure
import com.diid.stayflow.booking.domain.model.BookingRoomStatus
import com.diid.stayflow.booking.domain.model.CheckoutTrigger
import com.diid.stayflow.booking.domain.model.RatePlan
import com.diid.stayflow.booking.domain.model.Reservation
import com.diid.stayflow.booking.domain.model.ReservationCheckoutIntent
import com.diid.stayflow.booking.domain.model.StayKind
import com.diid.stayflow.booking.domain.model.StayPrice
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertFalse
import org.junit.jupiter.api.Assertions.assertNull
import org.junit.jupiter.api.Assertions.assertTrue
import org.junit.jupiter.api.Test
import org.junit.jupiter.api.assertThrows
import java.time.Instant

/** Decision T11: what a stay is, fixed at creation, decides its money and its end; nothing reads the row's shape. */
class StayKindTest {
    private val now = Instant.parse("2026-10-01T03:00:00Z")

    @Test fun `only a booking or a walk-in is priced, and only a Guest QR stay ends at its expiry or by staff`() {
        assertEquals(setOf(StayKind.BOOKING, StayKind.WALK_IN), StayKind.entries.filter { it.priced }.toSet())
        assertEquals(setOf(StayKind.BOOKING), StayKind.entries.filter { it.bookingOwned }.toSet())
        assertEquals(setOf(StayKind.GUEST_QR), StayKind.entries.filter { it.endsAtExpiry }.toSet())
        assertEquals(setOf(StayKind.GUEST_QR), StayKind.entries.filter { it.staffManaged }.toSet())
    }

    @Test fun `the desk arrival is a priced walk-in in native mode and a money-free external stay elsewhere`() {
        val native = StayKind.deskArrival(nativePms = true)
        assertEquals(StayKind.WALK_IN, native)
        assertEquals(RatePlan.entries, native.arrivalRatePlans)
        assertEquals(listOf("READY"), native.arrivalRoomStatuses)
        val external = StayKind.deskArrival(nativePms = false)
        assertEquals(StayKind.EXTERNAL, external)
        assertTrue(external.arrivalRatePlans.isEmpty())
        assertEquals(listOf("READY", "OCCUPIED"), external.arrivalRoomStatuses)
    }

    @Test fun `a stay without a booking is in house until its checkout is finalized, a booking's stay follows its room`() {
        for (kind in listOf(StayKind.WALK_IN, StayKind.EXTERNAL, StayKind.GUEST_QR)) {
            val stay =
                Reservation.register(
                    "r",
                    "room",
                    now.plusSeconds(3_600),
                    now,
                    now,
                    code = "TEST0001",
                    accommodationId = "hotel",
                    kind = kind,
                )
            assertEquals(BookingRoomStatus.IN_HOUSE, stay.status, kind.name)
            val closed = stay.finalizeCheckout(now.plusSeconds(60))
            assertEquals(BookingRoomStatus.CHECKED_OUT, closed.status, kind.name)
            assertEquals(kind, closed.kind)
        }
        val booked =
            Reservation.register(
                "b",
                "room",
                now.plusSeconds(3_600),
                now,
                now,
                code = "TEST0002",
                accommodationId = "hotel",
                kind = StayKind.BOOKING,
            )
        assertNull(booked.status)
        assertNull(booked.finalizeCheckout(now.plusSeconds(60)).status)
    }

    @Test fun `a money-free checkout attempt finishes without recorded charges and refuses to record any`() {
        val attempt = ReservationCheckoutIntent("hotel", "r", now, CheckoutTrigger.RECEPTION, false, null)
        assertTrue(attempt.moneyFree)
        assertThrows<IllegalStateException> { attempt.priced(now) }
        val finished = attempt.finish(now.plusSeconds(60))
        assertEquals(now.plusSeconds(60), finished.finalizedAt)
        assertNull(finished.chargesRecordedAt)
    }

    @Test fun `a priced checkout attempt still waits for its charges`() {
        val attempt =
            ReservationCheckoutIntent(
                "hotel",
                "r",
                now,
                CheckoutTrigger.RECEPTION,
                false,
                StayPrice(RatePlan.DAY, 100_000, 100_000, emptyList()),
            )
        assertFalse(attempt.moneyFree)
        assertEquals("RESERVATION_CHARGES_PENDING", assertThrows<BookingFailure> { attempt.finish(now) }.code)
        assertEquals(now.plusSeconds(1), attempt.priced(now).finish(now.plusSeconds(1)).finalizedAt)
    }
}
