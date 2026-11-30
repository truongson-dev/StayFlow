package com.diid.stayflow.booking

import com.diid.stayflow.booking.domain.exception.BookingFailure
import com.diid.stayflow.booking.domain.exception.ReservationFailure
import com.diid.stayflow.booking.domain.exception.ReservationFailureKind
import com.diid.stayflow.booking.domain.model.BookingRoomStatus
import com.diid.stayflow.booking.domain.model.CheckoutTrigger
import com.diid.stayflow.booking.domain.model.ExternalStay
import com.diid.stayflow.booking.domain.model.ReservationCheckoutIntent
import com.diid.stayflow.booking.domain.model.StayKind
import com.diid.stayflow.booking.domain.service.ReservationPolicy
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertNull
import org.junit.jupiter.api.Test
import org.junit.jupiter.api.assertThrows
import java.time.Instant

class ReservationPolicyTest {
    @Test fun `registration requires no active stay for the room`() {
        val policy = ReservationPolicy()
        policy.requireNonOverlapping(false)
        assertEquals(
            ReservationFailureKind.CONFLICT,
            assertThrows<ReservationFailure> {
                policy.requireNonOverlapping(true)
            }.kind,
        )
    }

    @Test fun `an external PMS arrival takes no rate plan, shared folio or early surcharge, yet a waiver asks nothing (T11)`() {
        val policy = ReservationPolicy()
        policy.requireMoneyFreeArrival(null, null, null)
        policy.requireMoneyFreeArrival(null, null, false)
        for ((plan, folio, early) in listOf(Triple("DAY", null, null), Triple(null, "folio-1", null), Triple(null, null, true))) {
            val failure = assertThrows<ReservationFailure> { policy.requireMoneyFreeArrival(plan, folio, early) }
            assertEquals(ReservationFailureKind.CONFLICT, failure.kind)
            assertEquals("RESERVATION_PMS_EXTERNAL_NO_FOLIO", failure.code)
        }
    }

    @Test fun `an external PMS checkout takes no extras, review or late surcharge answer (T11)`() {
        val policy = ReservationPolicy()
        policy.requireMoneyFreeCheckout(extras = false, reviewed = false, lateSurcharge = null)
        for ((extras, reviewed, late) in listOf(Triple(true, false, null), Triple(false, true, null), Triple(false, false, false))) {
            assertEquals(
                "RESERVATION_PMS_EXTERNAL_NO_FOLIO",
                assertThrows<ReservationFailure> { policy.requireMoneyFreeCheckout(extras, reviewed, late) }.code,
            )
        }
    }

    @Test fun `staff extend or close only a Guest QR stay, every other kind ends through its checkout (T11)`() {
        val policy = ReservationPolicy()
        policy.requireStaffManaged(StayKind.GUEST_QR)
        for (kind in listOf(StayKind.BOOKING, StayKind.WALK_IN)) {
            assertEquals("RESERVATION_BOOKING_OWNED", assertThrows<ReservationFailure> { policy.requireStaffManaged(kind) }.code)
        }
        assertEquals(
            "RESERVATION_CHECKOUT_REQUIRED",
            assertThrows<ReservationFailure> { policy.requireStaffManaged(StayKind.EXTERNAL) }.code,
        )
    }

    @Test fun `an external stay has no rate plan or price (T11)`() {
        val now = Instant.parse("2026-10-01T03:00:00Z")
        val stay = ExternalStay("res-1", "hotel-a", "r101", "type-a", BookingRoomStatus.IN_HOUSE, now, null, "QR-1", now.plusSeconds(3_600))
        assertNull(stay.price)
        assertNull(stay.ratePlan)
        assertNull(stay.bookingId)
        stay.requireInHouse()
        val left = stay.copy(status = BookingRoomStatus.CHECKED_OUT, checkedOutAt = now.plusSeconds(60))
        assertEquals("RESERVATION_NOT_IN_HOUSE", assertThrows<BookingFailure> { left.requireInHouse() }.code)
    }

    @Test fun `a PMS checkout ends only an active checkout request (T11)`() {
        val now = Instant.parse("2026-10-01T03:00:00Z")
        val intent = ReservationCheckoutIntent("hotel-a", "res-1", now, CheckoutTrigger.GUEST, false, null)
        val ended = intent.endedByPms(now.plusSeconds(60))
        assertEquals(now.plusSeconds(60), ended.finalizedAt)
        assertEquals(ended, ended.endedByPms(now.plusSeconds(120)))
        val cancelled = intent.copy(cancelledAt = now)
        assertEquals(cancelled, cancelled.endedByPms(now.plusSeconds(60)))
    }
}
