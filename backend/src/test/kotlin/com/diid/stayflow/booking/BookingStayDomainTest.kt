package com.diid.stayflow.booking

import com.diid.stayflow.booking.domain.exception.BookingFailure
import com.diid.stayflow.booking.domain.exception.BookingFailureKind
import com.diid.stayflow.booking.domain.model.Booking
import com.diid.stayflow.booking.domain.model.BookingAccommodation
import com.diid.stayflow.booking.domain.model.BookingActorRef
import com.diid.stayflow.booking.domain.model.BookingCheckout
import com.diid.stayflow.booking.domain.model.BookingHoldPolicy
import com.diid.stayflow.booking.domain.model.BookingRoom
import com.diid.stayflow.booking.domain.model.BookingRoomStatus
import com.diid.stayflow.booking.domain.model.BookingSource
import com.diid.stayflow.booking.domain.model.BookingStatus
import com.diid.stayflow.booking.domain.model.CheckoutTrigger
import com.diid.stayflow.booking.domain.model.InspectionOutcome
import com.diid.stayflow.booking.domain.model.InspectionStatus
import com.diid.stayflow.booking.domain.model.PricedDate
import com.diid.stayflow.booking.domain.model.RatePlan
import com.diid.stayflow.booking.domain.model.ReleasedStay
import com.diid.stayflow.booking.domain.model.RoomTypeCapacity
import com.diid.stayflow.booking.domain.model.RoomTypeClaim
import com.diid.stayflow.booking.domain.model.StayInterval
import com.diid.stayflow.booking.domain.service.DepartureChange
import com.diid.stayflow.booking.domain.service.EarlyCheckInQuote
import com.diid.stayflow.booking.domain.service.EarlyDepartureRule
import com.diid.stayflow.booking.domain.service.EarlySurchargeRule
import com.diid.stayflow.booking.domain.service.LateCheckOutQuote
import com.diid.stayflow.booking.domain.service.LateSurchargeRule
import com.diid.stayflow.booking.domain.service.OverdueStay
import com.diid.stayflow.booking.domain.service.QuotedNights
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertFalse
import org.junit.jupiter.api.Assertions.assertNull
import org.junit.jupiter.api.Assertions.assertSame
import org.junit.jupiter.api.Assertions.assertThrows
import org.junit.jupiter.api.Assertions.assertTrue
import org.junit.jupiter.api.Test
import org.junit.jupiter.api.function.Executable
import java.time.Duration
import java.time.Instant
import java.time.LocalDate
import java.time.LocalTime
import java.time.ZoneId

/** Check-in, in-house edits and the checkout workflow of contract 03 §3. */
class BookingStayDomainTest {
    private val now = Instant.parse("2026-09-25T03:00:00Z")
    private val actor = BookingActorRef("STAFF", "clerk")

    // 03:00Z is 10:00 in Ho Chi Minh City on 2026-09-25.
    private val hotel = BookingAccommodation("hotel-a", ZoneId.of("Asia/Ho_Chi_Minh"), native = true)
    private val nights = listOf(PricedDate(LocalDate.parse("2026-09-25"), 500_000), PricedDate(LocalDate.parse("2026-09-26"), 500_000))

    private fun fails(
        code: String,
        kind: BookingFailureKind = BookingFailureKind.CONFLICT,
        block: () -> Unit,
    ): BookingFailure {
        val failure = assertThrows(BookingFailure::class.java, Executable(block))
        assertEquals(code, failure.code)
        assertEquals(kind, failure.kind)
        return failure
    }

    private fun confirmed(
        checkIn: Instant = now.plus(Duration.ofHours(4)),
        checkOut: Instant = checkIn.plus(Duration.ofDays(2)),
    ) = Booking.create(
        "b-1",
        "hotel-a",
        "BK26-0001",
        "guest-1",
        BookingSource.DIRECT,
        BookingStatus.CONFIRMED,
        checkIn,
        checkOut,
        null,
        null,
        BookingHoldPolicy(30, LocalTime.of(6, 0)),
        actor,
        now,
    )

    private fun row(booking: Booking) =
        BookingRoom.pending("br-1", booking, "type-1", "r101", RatePlan.DAY, 500_000, 1_000_000, nights, now)

    /** A workflow whose desk sent the rooms to inspection ([required]), or went on without it. */
    private fun checkout(required: Boolean = true): BookingCheckout {
        val inHouse = confirmed().checkIn(now, hotel)
        val started = BookingCheckout.start("co-1", inHouse, CheckoutTrigger.RECEPTION, "clerk", now)
        return if (required) started.inspectionSent(listOf("t-1", "t-2"), now) else started.inspectionSkipped(now)
    }

    @Test fun `the first room checks the booking in and later rooms keep it checked in`() {
        val booking = confirmed()
        val first = booking.checkIn(now, hotel)
        assertEquals(BookingStatus.CHECKED_IN, first.status)
        assertEquals(now, first.checkedInAt)
        assertEquals(booking.version + 1, first.version)
        val second = first.checkIn(now.plusSeconds(60), hotel)
        assertEquals(now, second.checkedInAt)
        assertEquals(first.version + 1, second.version)
        val ended = booking.copy(checkInAt = now.minus(Duration.ofDays(3)), checkOutAt = now.minus(Duration.ofHours(1)))
        assertEquals(Booking.STAY_ENDED, fails("BOOKING_INVALID_STATE") { ended.checkIn(now, hotel) }.params["reason"])
        val held = booking.copy(status = BookingStatus.HOLD)
        assertEquals("HOLD", fails("BOOKING_INVALID_STATE") { held.checkIn(now, hotel) }.params["status"])
    }

    @Test fun `check-in opens on the arrival date in the accommodation's time zone`() {
        // Same day, before the booked 14:00: an early check-in.
        assertEquals(BookingStatus.CHECKED_IN, confirmed().checkIn(now, hotel).status)
        // Arrival at 00:30 local tomorrow is still 17:30Z today, but the hotel's date is tomorrow.
        val tomorrow = confirmed(checkIn = Instant.parse("2026-09-25T17:30:00Z"))
        val early = fails("BOOKING_INVALID_STATE") { tomorrow.checkIn(now, hotel) }
        assertEquals(Booking.BEFORE_ARRIVAL, early.params["reason"])
        assertEquals("2026-09-26", early.params["arrivalDate"])
        // The hotel's date turns at local midnight (17:00Z), not at the booked hour or at UTC midnight.
        fails("BOOKING_INVALID_STATE") { tomorrow.checkIn(Instant.parse("2026-09-25T16:59:59Z"), hotel) }
        assertEquals(BookingStatus.CHECKED_IN, tomorrow.checkIn(Instant.parse("2026-09-25T17:00:00Z"), hotel).status)
        // The same instants in a UTC hotel fall on one date: an early check-in.
        val utc = hotel.copy(zone = ZoneId.of("UTC"))
        assertEquals(BookingStatus.CHECKED_IN, tomorrow.checkIn(now, utc).status)
        // A late arrival and a further room of a checked-in booking are not early.
        assertEquals(BookingStatus.CHECKED_IN, confirmed().copy(checkInAt = now.minus(Duration.ofHours(2))).checkIn(now, hotel).status)
        val seated = tomorrow.checkIn(Instant.parse("2026-09-25T17:00:00Z"), hotel)
        assertEquals(BookingStatus.CHECKED_IN, seated.checkIn(Instant.parse("2026-09-25T18:00:00Z"), hotel).status)
        val later = confirmed(checkIn = now.plus(Duration.ofDays(3)))
        assertEquals(Booking.BEFORE_ARRIVAL, fails("BOOKING_INVALID_STATE") { later.checkIn(now, hotel) }.params["reason"])
        // B87: the early check-in quote follows the same rule, so a future arrival is not applicable.
        assertTrue(later.beforeArrival(now, hotel))
        assertFalse(later.checkInOpen(now, hotel))
        assertFalse(tomorrow.checkInOpen(Instant.parse("2026-09-25T16:59:59Z"), hotel))
        assertTrue(tomorrow.checkInOpen(Instant.parse("2026-09-25T17:00:00Z"), hotel))
        assertTrue(confirmed().checkInOpen(now, hotel))
        assertTrue(seated.checkInOpen(Instant.parse("2026-09-25T18:00:00Z"), hotel))
        assertFalse(confirmed().copy(status = BookingStatus.HOLD).checkInOpen(now, hotel))
        val ended = confirmed().copy(checkInAt = now.minus(Duration.ofDays(3)), checkOutAt = now.minus(Duration.ofHours(1)))
        assertFalse(ended.checkInOpen(now, hotel))
    }

    @Test fun `a pending row checks in once and checks out only from in house`() {
        val row = row(confirmed())
        val inHouse = row.checkIn("r102", "res-1", now)
        assertEquals(BookingRoomStatus.IN_HOUSE, inHouse.status)
        assertEquals("r102", inHouse.roomId)
        assertEquals("res-1", inHouse.reservationId)
        assertEquals("br-1", fails("BOOKING_INVALID_STATE") { inHouse.checkIn("r102", "res-2", now) }.params["bookingRoomId"])
        fails("BOOKING_INVALID_STATE") { row.checkOut(now) }
        val out = inHouse.checkOut(now.plusSeconds(1))
        assertEquals(BookingRoomStatus.CHECKED_OUT, out.status)
        assertEquals(now.plusSeconds(1), out.checkedOutAt)
        fails("BOOKING_INVALID_STATE") { out.repriced(RatePlan.DAY, 1, 1, emptyList(), now) }
        assertEquals(2_000_000L, inHouse.repriced(RatePlan.DAY, 500_000, 2_000_000, emptyList(), now).roomTotal)
        // An extension keeps the nights already priced and adds the new ones on top.
        val third = PricedDate(LocalDate.parse("2026-09-27"), 750_000)
        val extended = inHouse.extended(500_000, 750_000, listOf(third), now)
        assertEquals(1_000_000L, extended.baseAmount)
        assertEquals(1_750_000L, extended.roomTotal)
        assertEquals(nights + third, extended.pricedDates)
        assertEquals(1_750_000L, extended.pricedDates.sumOf { it.amount })
        fails("BOOKING_INVALID_STATE") { out.extended(1, 1, emptyList(), now) }
    }

    @Test fun `a check-in is reversed only on its business date before the stay ends and the booking is due in again`() {
        val policy = BookingHoldPolicy(30, LocalTime.of(6, 0))
        val booking = confirmed().checkIn(now, hotel)
        val row = row(booking).checkIn("r101", "res-1", now)
        val later = now.plus(Duration.ofHours(3))
        assertTrue(booking.checkInReversible(row, later, hotel, policy))
        val reversed = booking.reverseCheckIn(row, listOf(row), later, hotel, policy)
        assertEquals(BookingStatus.CONFIRMED, reversed.status)
        assertNull(reversed.checkedInAt)
        assertEquals(booking.checkInAt, reversed.checkInAt)
        assertEquals(booking.version + 1, reversed.version)
        // A room never checked in does not keep it in house; another room in house or already gone does.
        val pending = row(booking).copy(id = "br-2")
        assertEquals(BookingStatus.CONFIRMED, booking.reverseCheckIn(row, listOf(row, pending), later, hotel, policy).status)
        val stays = row.copy(id = "br-2", reservationId = "res-2")
        val kept = booking.reverseCheckIn(row, listOf(row, stays), later, hotel, policy)
        assertEquals(BookingStatus.CHECKED_IN, kept.status)
        assertEquals(now, kept.checkedInAt)
        assertEquals(
            BookingStatus.CHECKED_IN,
            booking.reverseCheckIn(row, listOf(row, stays.checkOut(later)), later, hotel, policy).status,
        )
        // Business date 2026-09-25 closes at 06:00 local the next morning (23:00Z).
        val closes = Instant.parse("2026-09-25T23:00:00Z")
        assertEquals(BookingStatus.CONFIRMED, booking.reverseCheckIn(row, listOf(row), closes.minusSeconds(1), hotel, policy).status)
        val closed = fails("BOOKING_INVALID_STATE") { booking.reverseCheckIn(row, listOf(row), closes, hotel, policy) }
        assertEquals(Booking.REVERSE_CLOSED, closed.params["reason"])
        assertEquals("br-1", closed.params["bookingRoomId"])
        assertFalse(booking.checkInReversible(row, closes, hotel, policy))
        // A short stay that already ended is checked out instead.
        val short = confirmed(checkIn = now, checkOut = now.plus(Duration.ofHours(2))).checkIn(now, hotel)
        val ended = fails("BOOKING_INVALID_STATE") { short.reverseCheckIn(row, listOf(row), later, hotel, policy) }
        assertEquals(Booking.STAY_ENDED, ended.params["reason"])
        assertFalse(short.checkInReversible(row, later, hotel, policy))
        // Only an in-house row of a checked-in booking; a guest request to leave hides the action.
        fails("BOOKING_INVALID_STATE") { booking.reverseCheckIn(pending, listOf(pending), later, hotel, policy) }
        fails("BOOKING_INVALID_STATE") { confirmed().reverseCheckIn(row, listOf(row), later, hotel, policy) }
        assertFalse(booking.checkInReversible(row.copy(checkoutRequestedAt = later), later, hotel, policy))
        assertFalse(booking.checkInReversible(pending, later, hotel, policy))
    }

    @Test fun `a reversed room is due in again in the room it holds`() {
        val inHouse = row(confirmed()).checkIn("r102", "res-1", now).copy(checkoutRequestedAt = now.plusSeconds(30))
        val back = inHouse.reverseCheckIn(now.plusSeconds(60))
        assertEquals(BookingRoomStatus.PENDING, back.status)
        assertEquals("r102", back.roomId)
        assertNull(back.reservationId)
        assertNull(back.checkedInAt)
        assertNull(back.checkoutRequestedAt)
        assertEquals(now.plusSeconds(60), back.updatedAt)
        assertEquals(inHouse.pricedDates, back.pricedDates)
        fails("BOOKING_INVALID_STATE") { back.reverseCheckIn(now.plusSeconds(90)) }
    }

    @Test fun `a reversed room releases its stay and expires with the booking`() {
        val booking = confirmed().checkIn(now, hotel)
        val inHouse = row(booking).checkIn("r102", "res-1", now)
        val back = inHouse.reverseCheckIn(now.plusSeconds(60))
        val released = booking.releasedStay(back)
        assertEquals(ReleasedStay(booking.accommodationId, back.id, booking.checkOutAt), released)
        // A row still holding its stay, or one of another booking, releases nothing.
        fails("BOOKING_INVALID_STATE") { booking.releasedStay(inHouse) }
        assertThrows(IllegalArgumentException::class.java) { booking.releasedStay(back.copy(bookingId = "other")) }
    }

    @Test fun `an in-house booking only extends its check-out and edits its note`() {
        val booking = confirmed().checkIn(now, hotel)
        val later = booking.checkOutAt.plus(Duration.ofDays(1))
        val extended = booking.reviseInHouse(later, "late flight", now)
        assertEquals(later, extended.checkOutAt)
        assertEquals("late flight", extended.note)
        val earlier = booking.checkOutAt.minus(Duration.ofHours(1))
        val refused = fails("BOOKING_INVALID_INPUT", BookingFailureKind.INVALID_INPUT) { booking.reviseInHouse(earlier, null, now) }
        assertEquals("checkOut", refused.params["field"])
        assertEquals("IN_HOUSE_STAY_CAN_ONLY_EXTEND", refused.params["reason"])
        fails("BOOKING_INVALID_STATE") { confirmed().reviseInHouse(later, null, now) }
        val out = booking.checkOut(now)
        assertEquals(BookingStatus.CHECKED_OUT, out.status)
        fails("BOOKING_INVALID_STATE") { out.checkOut(now) }
    }

    @Test fun `extending an overdue stay to another past instant has a future-time reason`() {
        val booking = confirmed().checkIn(now, hotel)
        val proposed = booking.checkOutAt.plusSeconds(30)
        val later = proposed.plusSeconds(1)
        val failure =
            fails("BOOKING_INVALID_INPUT", BookingFailureKind.INVALID_INPUT) {
                booking.reviseInHouse(proposed, null, later)
            }
        assertEquals("checkOut", failure.params["field"])
        assertEquals("CHECK_OUT_MUST_BE_IN_FUTURE", failure.params["reason"])
    }

    @Test fun `an in-house booking is overdue from its check-out time until it checks out`() {
        val booking = confirmed().checkIn(now, hotel)
        assertFalse(confirmed().overdue(booking.checkOutAt))
        assertFalse(booking.overdue(booking.checkOutAt.minusSeconds(1)))
        assertTrue(booking.overdue(booking.checkOutAt))
        assertTrue(booking.overdue(booking.checkOutAt.plus(Duration.ofDays(2))))
        assertFalse(booking.checkOut(now).overdue(booking.checkOutAt))
    }

    @Test fun `inspection completes only when every task is completed`() {
        val checkout = checkout()
        assertFalse(checkout.inspected)
        val pending =
            listOf(InspectionOutcome("t-1", InspectionStatus.COMPLETED, now), InspectionOutcome("t-2", InspectionStatus.PENDING, null))
        assertSame(checkout, checkout.inspectionProgress(pending, now))
        val cancelled =
            listOf(InspectionOutcome("t-1", InspectionStatus.COMPLETED, now), InspectionOutcome("t-2", InspectionStatus.CANCELLED, null))
        assertSame(checkout, checkout.inspectionProgress(cancelled, now))
        assertSame(checkout, checkout.inspectionProgress(pending.take(1), now))
        assertEquals(2, fails("BOOKING_INSPECTION_PENDING") { checkout.requireInspected() }.params["pending"])
        fails("BOOKING_INSPECTION_PENDING") { checkout.recordCharges("clerk", now) }
        val last = now.plusSeconds(90)
        val done =
            checkout.inspectionProgress(
                listOf(
                    InspectionOutcome("t-1", InspectionStatus.COMPLETED, now),
                    InspectionOutcome("t-2", InspectionStatus.COMPLETED, last),
                ),
                last.plusSeconds(5),
            )
        assertEquals(last, done.inspectionCompletedAt)
        assertTrue(done.inspected)
        assertTrue(checkout(required = false).inspected)
        val renewed = checkout.withInspectionTasks(listOf("t-3", "t-2"), now.plusSeconds(1))
        assertEquals(listOf("t-3", "t-2"), renewed.inspectionTaskIds)
        assertSame(renewed, renewed.withInspectionTasks(listOf("t-3", "t-2"), now.plusSeconds(2)))
    }

    @Test fun `a started workflow is undecided and never blocks, only a sent inspection that is open does`() {
        val started = BookingCheckout.start("co-1", confirmed().checkIn(now, hotel), CheckoutTrigger.RECEPTION, "clerk", now)
        assertFalse(started.inspectionDecided)
        assertTrue(started.inspected)
        assertEquals(emptyList<String>(), started.inspectionTaskIds)
        started.requireInspected()

        val sent = started.inspectionSent(listOf("t-1", "t-2"), now.plusSeconds(5))
        assertTrue(sent.inspectionDecided)
        assertFalse(sent.inspected)
        assertEquals(listOf("t-1", "t-2"), sent.inspectionTaskIds)
        assertEquals(2, fails("BOOKING_INSPECTION_PENDING") { sent.requireInspected() }.params["pending"])
        fails("BOOKING_INSPECTION_PENDING") { sent.recordCharges("clerk", now) }
        assertSame(sent, sent.inspectionSent(listOf("t-3"), now.plusSeconds(6)))
    }

    @Test fun `skipping is the desk's first choice that stands, also while a sent inspection is open`() {
        val skipped = checkout(required = false)
        assertTrue(skipped.inspectionDecided)
        assertTrue(skipped.inspected)
        assertEquals(now, skipped.inspectionSkippedAt)
        assertSame(skipped, skipped.inspectionSkipped(now.plusSeconds(9)))
        assertSame(skipped, skipped.inspectionSent(listOf("t-9"), now.plusSeconds(9)))

        val pending = checkout()
        val leftOpen = pending.inspectionSkipped(now.plusSeconds(30))
        assertFalse(leftOpen.inspectionRequired)
        assertEquals(now.plusSeconds(30), leftOpen.inspectionSkippedAt)
        leftOpen.requireInspected()

        // Task progress after the skip cannot bring the inspection back.
        assertSame(leftOpen, leftOpen.inspectionProgress(listOf(InspectionOutcome("t-1", InspectionStatus.COMPLETED, now)), now))

        // A finished inspection stays and cannot be skipped.
        val done = pending.inspectionProgress(listOf("t-1", "t-2").map { InspectionOutcome(it, InspectionStatus.COMPLETED, now) }, now)
        assertSame(done, done.inspectionSkipped(now.plusSeconds(60)))
    }

    @Test fun `recording the charges of an undecided workflow goes on without inspection`() {
        val started = BookingCheckout.start("co-1", confirmed().checkIn(now, hotel), CheckoutTrigger.RECEPTION, "clerk", now)
        val charged = started.recordCharges("clerk", now.plusSeconds(10))
        assertEquals(now.plusSeconds(10), charged.inspectionSkippedAt)
        assertFalse(charged.inspectionRequired)
        assertEquals(now.plusSeconds(10), charged.chargesRecordedAt)
    }

    @Test fun `cancellation closes at key return even when a refund remains due`() {
        val started = checkout(required = false)
        started.requireCancellable()
        val charged = started.recordCharges("clerk", now)
        charged.requireCancellable()
        val keyed = charged.returnKey("clerk", -100, now)
        assertEquals("KEY_RETURNED", fails("BOOKING_INVALID_STATE") { keyed.requireCancellable() }.params["reason"])
        fails("BOOKING_REFUND_DUE") { keyed.finalize("clerk", -100, now) }
        val finalized = keyed.finalize("clerk", 0, now)
        assertEquals("CHECKOUT_FINALIZED", fails("BOOKING_INVALID_STATE") { finalized.requireCancellable() }.params["reason"])
    }

    @Test fun `the workflow runs charges then key then finalize and repeats keep the first milestone`() {
        val checkout = checkout(required = false)
        fails("BOOKING_CHARGES_REQUIRED") { checkout.printInvoice("clerk", now) }
        fails("BOOKING_CHARGES_REQUIRED") { checkout.returnKey("clerk", 0, now) }
        fails("BOOKING_KEY_NOT_RETURNED") { checkout.finalize("clerk", 0, now) }
        val charged = checkout.recordCharges("clerk", now)
        val recharged = charged.recordCharges("owner", now.plusSeconds(10))
        assertEquals(now.plusSeconds(10), recharged.chargesRecordedAt)
        assertEquals("owner", recharged.chargesRecordedBy)
        val printed = recharged.printInvoice("clerk", now.plusSeconds(20))
        assertSame(printed, printed.printInvoice("owner", now.plusSeconds(30)))
        assertEquals(500L, fails("BOOKING_BALANCE_DUE") { printed.returnKey("clerk", 500, now) }.params["balance"])
        val key = printed.returnKey("clerk", -100, now.plusSeconds(40))
        assertEquals(now.plusSeconds(40), key.keyReturnedAt)
        assertSame(key, key.returnKey("clerk", 900, now.plusSeconds(50)))
        assertEquals(BookingCheckout.KEY_RETURNED, fails("BOOKING_INVALID_STATE") { key.recordCharges("clerk", now) }.params["reason"])
        assertEquals(300L, fails("BOOKING_BALANCE_DUE") { key.finalize("clerk", 300, now) }.params["balance"])
        // Decision B8: an overpaid folio is refunded to zero before the checkout closes it.
        assertEquals(-100L, fails("BOOKING_REFUND_DUE") { key.finalize("clerk", -100, now) }.params["balance"])
        val finalized = key.finalize("clerk", 0, now.plusSeconds(60))
        assertTrue(finalized.finalized)
        assertSame(finalized, finalized.finalize("owner", -100, now.plusSeconds(70)))
        assertNull(checkout.invoicePrintedAt)
    }

    @Test fun `late check-out surcharge needs a confirmation or policy auto-apply`() {
        assertEquals(0L, LateSurchargeRule.decide(LateCheckOutQuote("NONE", 0, false), null))
        val hourly = LateCheckOutQuote("HOURLY", 150_000, false)
        assertEquals(150_000L, fails("BOOKING_LATE_SURCHARGE_CONFIRM_REQUIRED") { LateSurchargeRule.decide(hourly, null) }.params["amount"])
        assertEquals(150_000L, LateSurchargeRule.decide(hourly, true))
        assertEquals(0L, LateSurchargeRule.decide(hourly, false))
        // Decision I9: a clerk without billing.folio.read may apply the surcharge but not waive it.
        fails("BOOKING_FORBIDDEN", BookingFailureKind.FORBIDDEN) { LateSurchargeRule.decide(hourly, false, mayWaive = false) }
        assertEquals(150_000L, LateSurchargeRule.decide(hourly, true, mayWaive = false))
        assertEquals(150_000L, LateSurchargeRule.decide(hourly.copy(autoApplyToFolio = true), false, mayWaive = false))
        assertEquals(150_000L, LateSurchargeRule.decide(hourly.copy(autoApplyToFolio = true), null))
        assertEquals(150_000L, LateSurchargeRule.decide(hourly.copy(autoApplyToFolio = true), false))
    }

    @Test fun `every room leaving late owes its own surcharge and the desk decides on their total once`() {
        val twin = LateCheckOutQuote("HOURLY", 150_000, false)
        val suite = LateCheckOutQuote("HALF_DAY", 400_000, false)
        val free = LateCheckOutQuote("NONE", 0, false)
        val rooms = listOf(twin, suite, free)
        assertEquals(LateCheckOutQuote("HALF_DAY", 550_000, false), LateCheckOutQuote.combined(rooms))
        assertEquals("NONE", LateCheckOutQuote.combined(emptyList()).tier)
        assertEquals(550_000L, fails("BOOKING_LATE_SURCHARGE_CONFIRM_REQUIRED") { LateSurchargeRule.decide(rooms, null) }.params["amount"])
        assertEquals(listOf(150_000L, 400_000L, 0L), LateSurchargeRule.decide(rooms, true))
        assertEquals(listOf(0L, 0L, 0L), LateSurchargeRule.decide(rooms, false))
        fails("BOOKING_FORBIDDEN", BookingFailureKind.FORBIDDEN) { LateSurchargeRule.decide(rooms, false, mayWaive = false) }
        // The combined tier is the highest one any room reached, an overnight (HOUR stay) between hours and half day.
        assertEquals("OVERNIGHT", LateCheckOutQuote.combined(listOf(twin, LateCheckOutQuote("OVERNIGHT", 500_000, false))).tier)
        assertEquals("HALF_DAY", LateCheckOutQuote.combined(rooms + LateCheckOutQuote("OVERNIGHT", 500_000, false)).tier)
        // Auto-applied by policy: posted whatever the desk sent.
        val auto = rooms.map { it.copy(autoApplyToFolio = true) }
        assertEquals(listOf(150_000L, 400_000L, 0L), LateSurchargeRule.decide(auto, null))
        assertEquals(listOf(150_000L, 400_000L, 0L), LateSurchargeRule.decide(auto, false, mayWaive = false))
    }

    @Test fun `an early departure keeps the nights slept and the stay ends when the guest left`() {
        val three = nights + PricedDate(LocalDate.parse("2026-09-27"), 600_000)
        val booking = confirmed()
        val inHouse =
            BookingRoom
                .pending(
                    "br-1",
                    booking,
                    "type-1",
                    "r101",
                    RatePlan.DAY,
                    1_500_000,
                    1_600_000,
                    three,
                    now,
                ).checkIn("r101", "s-1", now)
        // Leaving on 09-26 drops the 26th and the 27th with their price; the base shrinks in proportion.
        val left = inHouse.departing(LocalDate.parse("2026-09-26"), now)
        assertEquals(listOf(three[0]), left.pricedDates)
        assertEquals(500_000, left.baseAmount)
        assertEquals(500_000, left.roomTotal)
        // Leaving on the arrival date still pays the first night; leaving after the last night changes nothing.
        assertEquals(listOf(three[0]), inHouse.departing(LocalDate.parse("2026-09-25"), now).pricedDates)
        assertSame(inHouse, inHouse.departing(LocalDate.parse("2026-09-28"), now))
        // An hourly row is priced for its block.
        val hourly = inHouse.copy(ratePlan = RatePlan.HOUR)
        assertSame(hourly, hourly.departing(LocalDate.parse("2026-09-26"), now))
        // A DAY row cut short whose guest stayed on has unpriced nights up to the check-out date.
        assertEquals(LocalDate.parse("2026-09-26"), left.unpricedFrom(LocalDate.parse("2026-09-28")))
        assertNull(left.unpricedFrom(LocalDate.parse("2026-09-26")))
        assertNull(inHouse.unpricedFrom(LocalDate.parse("2026-09-28")))
        assertEquals(
            LocalDate.parse("2026-09-26"),
            left.copy(ratePlan = RatePlan.OVERNIGHT).unpricedFrom(LocalDate.parse("2026-09-28")),
        )
        assertNull(left.copy(ratePlan = RatePlan.HOUR).unpricedFrom(LocalDate.parse("2026-09-28")))

        val change = DepartureChange.of(LocalDate.parse("2026-09-26"), listOf(inHouse to left))
        assertEquals(2, change.nights)
        assertTrue(change.changed)
        assertFalse(DepartureChange.of(LocalDate.parse("2026-09-28"), listOf(inHouse to inHouse)).changed)
        val asked = fails("BOOKING_EARLY_DEPARTURE_CONFIRM_REQUIRED") { EarlyDepartureRule.require(change, null, showAmounts = true) }
        assertEquals(1_600_000L, asked.params["roomTotal"])
        assertEquals(500_000L, asked.params["adjustedRoomTotal"])
        val hidden = fails("BOOKING_EARLY_DEPARTURE_CONFIRM_REQUIRED") { EarlyDepartureRule.require(change, false, showAmounts = false) }
        assertEquals(setOf("departureDate", "nights"), hidden.params.keys)
        EarlyDepartureRule.require(change, true, showAmounts = false)

        // Finalize before the booked check-out moves the check-out to the departure.
        val stay = booking.checkIn(booking.checkInAt, hotel)
        val leaving = booking.checkInAt.plus(Duration.ofDays(1))
        assertEquals(leaving, stay.checkOut(leaving).checkOutAt)
        assertEquals(booking.checkInAt, stay.checkOut(leaving).checkInAt)
        val late = booking.checkOutAt.plus(Duration.ofHours(1))
        assertEquals(booking.checkOutAt, stay.checkOut(late).checkOutAt)
        assertEquals(late, stay.checkOut(late).checkedOutAt)

        // B84: a guest checked in before the booked check-in who leaves before it still ends the stay then; the
        // check-in moves to the actual arrival so the stay keeps a length.
        val arrived = booking.checkInAt.minus(Duration.ofHours(3))
        val gone = booking.checkInAt.minus(Duration.ofHours(1))
        val out = booking.checkIn(arrived, hotel).checkOut(gone)
        assertEquals(gone, out.checkOutAt)
        assertEquals(arrived, out.checkInAt)
        assertEquals(gone, out.checkedOutAt)
    }

    @Test fun `a stay left on past its check-out owes each night at the price of its date and only once`() {
        // Booked until the 27th: the nights of the 25th and 26th are priced.
        val first = LocalDate.parse("2026-09-27")
        val quoted = QuotedNights(nights + listOf(PricedDate(first, 700_000), PricedDate(first.plusDays(1), 800_000)), 2_000_000)
        // Both nights past the check-out are added at their own price, with their share of the base.
        val owed = OverdueStay.of(first, 2, nights) { quoted }
        assertEquals(listOf(PricedDate(first, 700_000), PricedDate(first.plusDays(1), 800_000)), owed.added)
        assertEquals(owed.added, owed.nights)
        assertEquals(1_500_000, owed.addedTotal)
        assertEquals(1_000_000, owed.addedBase)
        // A repeat finds them priced and neither adds nor asks pricing; a third night adds only that night.
        val held = nights + owed.added
        val repeated = OverdueStay.of(first, 2, held) { error("priced already") }
        assertTrue(repeated.added.isEmpty())
        assertEquals(owed.added, repeated.nights)
        val third = OverdueStay.of(first, 3, held) { QuotedNights(held + PricedDate(first.plusDays(2), 900_000), 4_000_000) }
        assertEquals(listOf(PricedDate(first.plusDays(2), 900_000)), third.added)
        assertEquals(3, third.nights.size)

        // The nights are billed on the row like an extension; cancelling the checkout gives them back.
        val row =
            BookingRoom
                .pending("br-1", confirmed(), "type-1", "r101", RatePlan.DAY, 1_000_000, 1_000_000, nights, now)
                .checkIn("r101", "s-1", now)
        val billed = row.extended(owed.addedBase, owed.addedTotal, owed.added, now)
        assertEquals(2_500_000, billed.roomTotal)
        assertEquals(held, billed.pricedDates)
        val released = billed.withoutOverdue(first, now)
        assertEquals(nights, released.pricedDates)
        assertEquals(1_000_000, released.roomTotal)
        assertEquals(1_000_000, released.baseAmount)
        assertSame(released, released.withoutOverdue(first, now))

        // An HOUR stay holds its hours on the check-in date; the nights it owes come after the booked check-out date.
        val hours = listOf(PricedDate(LocalDate.parse("2026-09-26"), 300_000))
        val hourRow =
            BookingRoom
                .pending("br-2", confirmed(), "type-1", "r102", RatePlan.HOUR, 300_000, 300_000, hours, now)
                .checkIn("r102", "s-1", now)
        val checkOutDate = LocalDate.parse("2026-09-26")
        val dayAfter = checkOutDate.plusDays(1)
        val dayNights = listOf(PricedDate(dayAfter, 650_000), PricedDate(dayAfter.plusDays(1), 650_000))
        val hourNights = OverdueStay.of(dayAfter, 2, hours) { QuotedNights(hours + dayNights, 1_950_000) }
        assertEquals(dayNights, hourNights.added)
        assertEquals(1_300_000, hourNights.addedBase)
        val hourBilled = hourRow.extended(hourNights.addedBase, hourNights.addedTotal, hourNights.added, now)
        assertEquals(1_600_000, hourBilled.roomTotal)
        val hourReleased = hourBilled.withoutOverdue(checkOutDate, now)
        assertEquals(hours, hourReleased.pricedDates)
        assertEquals(300_000, hourReleased.roomTotal)
        assertEquals(300_000, hourReleased.baseAmount)
        assertSame(hourReleased, hourReleased.withoutOverdue(checkOutDate, now))
        // A repeat finds the days priced already.
        assertTrue(OverdueStay.of(dayAfter, 2, hourBilled.pricedDates) { error("priced already") }.added.isEmpty())

        // The nights are not an early departure: the rule asks about the settled row, which still holds every night.
        assertFalse(DepartureChange.of(first.plusDays(2), listOf(billed to billed)).changed)
        assertEquals(2, LateCheckOutQuote("NONE", 0, false, 2).overdueNights)
    }

    @Test fun `one room checks out or moves only while the booking is in house`() {
        val booking = confirmed()
        val stay = booking.checkIn(booking.checkInAt, hotel)
        assertEquals(BookingStatus.CHECKED_IN, stay.checkOutRoom(booking.checkInAt).status)
        fails("BOOKING_INVALID_STATE") { booking.checkOutRoom(now) }
        fails("BOOKING_INVALID_STATE") { booking.moveRoom(now) }
        val overdue = booking.checkOutAt.plus(Duration.ofHours(1))
        assertEquals(Booking.STAY_ENDED, fails("BOOKING_INVALID_STATE") { stay.moveRoom(overdue) }.params["reason"])

        val pending = row(booking)
        val moveDay = LocalDate.parse("2026-09-26")
        fails("BOOKING_INVALID_STATE") { pending.moved("type-2", "r102", moveDay, now) }
        val inHouse = pending.checkIn("r101", "s-1", now)
        val kept = inHouse.moved("type-2", "r102", moveDay, now)
        assertEquals("r102", kept.roomId)
        assertEquals("type-2", kept.roomTypeId)
        assertEquals(inHouse.roomTotal, kept.roomTotal)
        assertEquals(inHouse.pricedDates.map { it.date to it.amount }, kept.pricedDates.map { it.date to it.amount })
        // The night slept before the move stays with the old room; the nights ahead count for the new one.
        assertEquals(listOf("type-1", "type-2"), kept.pricedDates.map { it.roomTypeOf(kept) })
        assertEquals(listOf("r101", null), kept.pricedDates.map { it.roomId })
        // A second move keeps the first room of the night already tied to it.
        val again = kept.moved("type-3", "r103", LocalDate.parse("2026-09-27"), now)
        assertEquals(listOf("type-1", "type-2"), again.pricedDates.map { it.roomTypeOf(again) })
        assertEquals(listOf("r101", "r102"), again.pricedDates.map { it.roomId })
        // A re-rate keeps the nights slept at their price.
        val (base, slept) = inHouse.pricedBefore(LocalDate.parse("2026-09-26"))
        assertEquals(listOf(nights[0]), slept)
        assertEquals(250_000, base)
        val rerated =
            inHouse.movedRerated(
                "type-2",
                "r102",
                base + 400_000,
                500_000 + 800_000,
                slept + PricedDate(LocalDate.parse("2026-09-26"), 800_000),
                moveDay,
                now,
            )
        assertEquals(1_300_000, rerated.roomTotal)
        assertEquals(listOf(500_000L, 800_000L), rerated.pricedDates.map { it.amount })
        assertEquals(listOf("type-1", "type-2"), rerated.pricedDates.map { it.roomTypeOf(rerated) })
        // Reports split a moved row by the type that hosted each night.
        assertEquals(mapOf("type-1" to 500_000L, "type-2" to 800_000L), rerated.byRoomType().mapValues { it.value.roomTotal })
        assertEquals(mapOf("type-1" to 1_000_000L), inHouse.byRoomType().mapValues { it.value.roomTotal })
        // Shortening the stay re-quotes it, yet the night slept before the move keeps its room.
        val shortened = rerated.repriced(RatePlan.DAY, 250_000, 450_000, listOf(PricedDate(LocalDate.parse("2026-09-25"), 450_000)), now)
        assertEquals("type-1", shortened.pricedDates.single().roomTypeOf(shortened))
    }

    @Test fun `early check-in surcharge is quoted first and then applied or waived like the late one`() {
        val none = EarlyCheckInQuote("NONE", now, 10, 0, false)
        assertEquals(0L, EarlySurchargeRule.decide(none, null, mayWaive = false))
        val hourly = EarlyCheckInQuote("HOURLY", now, 120, 200_000, false)
        val confirm = fails("BOOKING_EARLY_SURCHARGE_CONFIRM_REQUIRED") { EarlySurchargeRule.decide(hourly, null, mayWaive = true) }
        assertEquals(200_000L, confirm.params["amount"])
        // The prompt names the time the surcharge runs from and how early the guest is (B90).
        assertEquals(now.toString(), confirm.params["scheduledCheckIn"])
        assertEquals(120L, confirm.params["earlyMinutes"])
        assertEquals(200_000L, EarlySurchargeRule.decide(hourly, true, mayWaive = false))
        assertEquals(0L, EarlySurchargeRule.decide(hourly, false, mayWaive = true))
        // Waiving takes billing.folio.read, as for the late check-out surcharge (decision I9).
        fails("BOOKING_FORBIDDEN", BookingFailureKind.FORBIDDEN) { EarlySurchargeRule.decide(hourly, false, mayWaive = false) }
        val auto = hourly.copy(autoApplyToFolio = true)
        assertEquals(200_000L, EarlySurchargeRule.decide(auto, null, mayWaive = false))
        assertEquals(200_000L, EarlySurchargeRule.decide(auto, false, mayWaive = true))
    }

    @Test fun `room type capacity counts the busiest instant and overdue stays stay open-ended`() {
        val day = Duration.ofDays(1)
        val interval = StayInterval(now, now.plus(day.multipliedBy(4)))
        val claims =
            listOf(
                RoomTypeClaim("a", now, now.plus(day), inHouse = false),
                // Touching [a) and [b) share no instant.
                RoomTypeClaim("b", now.plus(day), now.plus(day.multipliedBy(2)), inHouse = false),
                RoomTypeClaim("c", now.plus(day.multipliedBy(3)), now.plus(day.multipliedBy(5)), inHouse = false),
                RoomTypeClaim("d", now.minus(day), now.plus(day.multipliedBy(3)).plusSeconds(1), inHouse = true),
            )
        assertEquals(2, RoomTypeCapacity.peak(claims, interval, now))
        assertEquals(0, RoomTypeCapacity.peak(emptyList(), interval, now))
        // An in-house row past its check-out holds the type until it checks out.
        val overdue = RoomTypeClaim("e", now.minus(day.multipliedBy(2)), now.minus(day), inHouse = true)
        assertEquals(1, RoomTypeCapacity.peak(listOf(overdue), interval, now))
        assertEquals(0, RoomTypeCapacity.peak(listOf(overdue.copy(inHouse = false)), interval, now))
    }

    @Test fun `room type capacity names the first instant its rows outnumber the rooms`() {
        val day = Duration.ofDays(1)
        val interval = StayInterval(now, now.plus(day.multipliedBy(30)))
        val claims =
            listOf(
                RoomTypeClaim("a", now.plus(day), now.plus(day.multipliedBy(3)), inHouse = false),
                RoomTypeClaim("b", now.plus(day.multipliedBy(2)), now.plus(day.multipliedBy(4)), inHouse = false),
                // Starts as "a" ends: the type has the room back by then.
                RoomTypeClaim("c", now.plus(day.multipliedBy(3)), now.plus(day.multipliedBy(5)), inHouse = false),
            )
        assertNull(RoomTypeCapacity.firstOverflow(claims, interval, now, 2))
        assertEquals(now.plus(day.multipliedBy(2)), RoomTypeCapacity.firstOverflow(claims, interval, now, 1))
        assertEquals(now.plus(day), RoomTypeCapacity.firstOverflow(claims, interval, now, 0))
        // An overdue in-house row still holds the type now.
        val overdue = RoomTypeClaim("d", now.minus(day.multipliedBy(2)), now.minus(day), inHouse = true)
        assertEquals(now, RoomTypeCapacity.firstOverflow(listOf(overdue), interval, now, 0))
    }
}
