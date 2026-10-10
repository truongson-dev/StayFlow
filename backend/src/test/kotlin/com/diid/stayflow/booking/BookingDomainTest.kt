package com.diid.stayflow.booking

import com.diid.stayflow.booking.domain.exception.BookingFailure
import com.diid.stayflow.booking.domain.exception.BookingFailureKind
import com.diid.stayflow.booking.domain.model.AgeGroup
import com.diid.stayflow.booking.domain.model.AvailabilityRules
import com.diid.stayflow.booking.domain.model.BookableRoom
import com.diid.stayflow.booking.domain.model.BookableRoomType
import com.diid.stayflow.booking.domain.model.Booking
import com.diid.stayflow.booking.domain.model.BookingAccommodation
import com.diid.stayflow.booking.domain.model.BookingActorRef
import com.diid.stayflow.booking.domain.model.BookingAttentionClaim
import com.diid.stayflow.booking.domain.model.BookingAttentionStates
import com.diid.stayflow.booking.domain.model.BookingCode
import com.diid.stayflow.booking.domain.model.BookingHoldPolicy
import com.diid.stayflow.booking.domain.model.BookingOccupant
import com.diid.stayflow.booking.domain.model.BookingRoom
import com.diid.stayflow.booking.domain.model.BookingRoomStatus
import com.diid.stayflow.booking.domain.model.BookingSource
import com.diid.stayflow.booking.domain.model.BookingStatus
import com.diid.stayflow.booking.domain.model.OccupancyBooking
import com.diid.stayflow.booking.domain.model.OccupancyRoom
import com.diid.stayflow.booking.domain.model.PricedDate
import com.diid.stayflow.booking.domain.model.RatePlan
import com.diid.stayflow.booking.domain.model.RoomBusinessState
import com.diid.stayflow.booking.domain.model.RoomBusinessStates
import com.diid.stayflow.booking.domain.model.RoomClaim
import com.diid.stayflow.booking.domain.model.RoomMove
import com.diid.stayflow.booking.domain.model.RoomStaySpan
import com.diid.stayflow.booking.domain.model.StayInterval
import com.diid.stayflow.booking.domain.model.StayName
import com.diid.stayflow.booking.domain.model.StayNameSource
import com.diid.stayflow.booking.domain.model.StayWindow
import com.diid.stayflow.booking.domain.model.UnavailableReason
import com.diid.stayflow.booking.domain.model.roomSpans
import com.diid.stayflow.booking.domain.service.CapacityRule
import com.diid.stayflow.booking.domain.service.OccupancyCalculator
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertFalse
import org.junit.jupiter.api.Assertions.assertNull
import org.junit.jupiter.api.Assertions.assertThrows
import org.junit.jupiter.api.Assertions.assertTrue
import org.junit.jupiter.api.Test
import org.junit.jupiter.api.function.Executable
import java.time.Duration
import java.time.Instant
import java.time.LocalDate
import java.time.LocalTime
import java.time.ZoneId

class BookingDomainTest {
    // 2026-09-25 10:00 in Asia/Ho_Chi_Minh.
    private val now = Instant.parse("2026-09-25T03:00:00Z")
    private val hotel = BookingAccommodation("hotel-a", ZoneId.of("Asia/Ho_Chi_Minh"), native = true)
    private val policy = BookingHoldPolicy(30, LocalTime.of(6, 0))
    private val actor = BookingActorRef("STAFF", "clerk")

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

    private fun booking(
        status: BookingStatus = BookingStatus.HOLD,
        checkIn: Instant = now.plus(Duration.ofDays(1)),
        checkOut: Instant = checkIn.plus(Duration.ofDays(2)),
    ) = Booking.create(
        "b-1",
        "hotel-a",
        "BK26-0001",
        "guest-1",
        BookingSource.DIRECT,
        status,
        checkIn,
        checkOut,
        null,
        null,
        policy,
        actor,
        now,
    )

    private fun at(text: String) = Instant.parse(text)

    @Test fun `a new booking holds until the policy expiry or confirms at once`() {
        val held = booking()
        assertEquals(BookingStatus.HOLD, held.status)
        assertEquals(now.plus(Duration.ofMinutes(30)), held.holdExpiresAt)
        assertEquals(0, held.version)
        val confirmed = booking(BookingStatus.CONFIRMED)
        assertNull(confirmed.holdExpiresAt)
        assertEquals(now, confirmed.confirmedAt)
        assertEquals(
            "status",
            fails("BOOKING_INVALID_INPUT", BookingFailureKind.INVALID_INPUT) {
                booking(BookingStatus.CHECKED_IN)
            }.params["field"],
        )
        fails("BOOKING_INVALID_INPUT", BookingFailureKind.INVALID_INPUT) { booking(checkOut = now.plus(Duration.ofDays(1))) }
    }

    @Test fun `check-in may lie at most fifteen minutes in the past`() {
        booking(checkIn = now.minus(Duration.ofMinutes(15)))
        val failure =
            fails("BOOKING_CHECK_IN_IN_PAST", BookingFailureKind.INVALID_INPUT) { booking(checkIn = now.minus(Duration.ofMinutes(16))) }
        assertEquals("checkIn", failure.params["field"])
        // An edit that keeps a check-in which has meanwhile passed is allowed; moving it into the past is not.
        val started = booking(BookingStatus.CONFIRMED, checkIn = now)
        val later = now.plus(Duration.ofHours(2))
        assertEquals(1, started.revise(started.checkInAt, started.checkOutAt, BookingSource.ZALO, "late", null, later).version)
        fails("BOOKING_CHECK_IN_IN_PAST", BookingFailureKind.INVALID_INPUT) {
            started.revise(now.plus(Duration.ofMinutes(30)), started.checkOutAt, started.source, null, null, later)
        }
    }

    @Test fun `lifecycle transitions follow contract 03`() {
        val held = booking()
        val confirmed = held.confirm(now.plus(Duration.ofMinutes(5)))
        assertEquals(BookingStatus.CONFIRMED, confirmed.status)
        assertNull(confirmed.holdExpiresAt)
        assertEquals(1, confirmed.version)
        assertEquals("CONFIRMED", fails("BOOKING_INVALID_STATE") { confirmed.confirm(now) }.params["status"])

        val expiredAt = now.plus(Duration.ofMinutes(30))
        assertTrue(held.holdExpired(expiredAt))
        assertEquals("HOLD_EXPIRED", fails("BOOKING_INVALID_STATE") { held.confirm(expiredAt) }.params["reason"])
        fails("BOOKING_INVALID_STATE") { held.revise(held.checkInAt, held.checkOutAt, held.source, null, null, expiredAt) }
        val expired = held.expire(expiredAt)
        assertEquals(BookingStatus.CANCELLED, expired.status)
        assertEquals(Booking.HOLD_EXPIRED, expired.cancelReason)
        fails("BOOKING_INVALID_STATE") { confirmed.expire(expiredAt) }

        val cancelled = confirmed.cancel("Guest asked", now)
        assertEquals(BookingStatus.CANCELLED, cancelled.status)
        assertEquals(now, cancelled.cancelledAt)
        fails("BOOKING_INVALID_STATE") { cancelled.cancel("again", now) }
        fails("BOOKING_INVALID_STATE") { cancelled.revise(now, now.plus(Duration.ofDays(1)), BookingSource.DIRECT, null, null, now) }
    }

    @Test fun `no-show is due once the business day of a confirmed arrival closes`() {
        // Arrival 2026-09-25 11:00 local; that business date closes 2026-09-26 06:00 local = 2026-09-25T23:00Z.
        val confirmed = booking(BookingStatus.CONFIRMED, checkIn = now.plus(Duration.ofHours(1)))
        val due = at("2026-09-25T23:00:00Z")
        assertEquals(due, confirmed.noShowFrom(hotel, policy))
        // 20:00 local the evening of the arrival is no longer a no-show (B36).
        assertFalse(confirmed.noShowDue(at("2026-09-25T13:00:00Z"), hotel, policy))
        assertFalse(confirmed.noShowDue(due.minusSeconds(1), hotel, policy))
        assertTrue(confirmed.noShowDue(due, hotel, policy))
        val noShow = confirmed.markNoShow(due, hotel, policy)
        assertEquals(BookingStatus.NO_SHOW, noShow.status)
        assertEquals(due, noShow.noShowAt)
        fails("BOOKING_INVALID_STATE") { booking(checkIn = now.plus(Duration.ofHours(1))).markNoShow(due, hotel, policy) }
        fails("BOOKING_INVALID_STATE") { confirmed.markNoShow(now, hotel, policy) }
        // An arrival booked for 02:00 belongs to the business date before, so it closes the same morning at 06:00.
        val small = booking(BookingStatus.CONFIRMED, checkIn = at("2026-09-25T19:00:00Z"))
        assertEquals(due, small.noShowFrom(hotel, policy))
        // A later close moves the no-show with it.
        assertEquals(
            at("2026-09-26T03:00:00Z"),
            confirmed.noShowFrom(hotel, BookingHoldPolicy(30, LocalTime.of(10, 0))),
        )
    }

    @Test fun `a no-show is reinstated only on the business date it was posted and before the departure`() {
        val due = at("2026-09-25T23:00:00Z")
        val noShow = booking(BookingStatus.CONFIRMED, checkIn = now.plus(Duration.ofHours(1))).markNoShow(due, hotel, policy)
        // The guest turns up at 09:00 local on 2026-09-26: business date 2026-09-26, the date the no-show was posted on.
        val later = at("2026-09-26T02:00:00Z")
        val reinstated = noShow.reinstate(later, hotel, policy)
        assertEquals(BookingStatus.CONFIRMED, reinstated.status)
        assertEquals(later, reinstated.checkInAt)
        assertEquals(noShow.checkOutAt, reinstated.checkOutAt)
        assertNull(reinstated.noShowAt)
        assertEquals(noShow.version + 1, reinstated.version)
        // From the next close on (2026-09-27 06:00 local) the business date has moved on.
        val closed = fails("BOOKING_INVALID_STATE") { noShow.reinstate(at("2026-09-26T23:00:00Z"), hotel, policy) }
        assertEquals(Booking.REINSTATE_CLOSED, closed.params["reason"])
        fails("BOOKING_INVALID_STATE") { reinstated.reinstate(later, hotel, policy) }
        // A one-night stay whose departure already passed cannot come back.
        val short = booking(BookingStatus.CONFIRMED, checkIn = now.plus(Duration.ofHours(1)), checkOut = at("2026-09-26T01:00:00Z"))
        val ended = fails("BOOKING_INVALID_STATE") { short.markNoShow(due, hotel, policy).reinstate(later, hotel, policy) }
        assertEquals(Booking.STAY_ENDED, ended.params["reason"])
    }

    @Test fun `a no-show room of an in-house booking is reinstated on the business date it was marked`() {
        // Arrival 2026-09-25 11:00 local; its business date closes 2026-09-26 06:00 local = 2026-09-25T23:00Z.
        val confirmed = booking(BookingStatus.CONFIRMED, checkIn = now.plus(Duration.ofHours(1)))
        val inHouse = confirmed.checkIn(at("2026-09-25T05:00:00Z"), hotel)
        val pending = BookingRoom.pending("br-2", confirmed, "t-1", "r-2", RatePlan.DAY, 500_000, 1_000_000, emptyList(), now)
        val due = at("2026-09-25T23:00:00Z")
        assertFalse(inHouse.roomNoShowDue(pending, due.minusSeconds(1), hotel, policy))
        assertTrue(inHouse.roomNoShowDue(pending, due, hotel, policy))
        val noShow = pending.noShow(due)
        assertEquals(due, noShow.noShowAt)
        assertFalse(inHouse.roomNoShowDue(noShow, due, hotel, policy))
        // 09:00 local on 2026-09-26 is still the business date the room was marked on.
        val later = at("2026-09-26T02:00:00Z")
        assertTrue(inHouse.roomReinstatable(noShow, later, hotel, policy))
        val next = inHouse.reinstateRoom(noShow, later, hotel, policy)
        assertEquals(BookingStatus.CHECKED_IN, next.status)
        assertEquals(inHouse.version + 1, next.version)
        val back = noShow.reinstated(RatePlan.DAY, 500_000, 500_000, emptyList(), later, inHouse = true)
        assertEquals(BookingRoomStatus.PENDING, back.status)
        assertNull(back.noShowAt)
        assertEquals(later, back.reinstatedAt)
        // A reinstated room is judged by the business date it came back on, not the booking's first arrival.
        assertFalse(inHouse.roomNoShowDue(back, at("2026-09-26T22:59:59Z"), hotel, policy))
        assertTrue(inHouse.roomNoShowDue(back, at("2026-09-26T23:00:00Z"), hotel, policy))
        // A booking-level reinstate keeps no expected arrival of its own on the row.
        assertNull(noShow.reinstated(RatePlan.DAY, 500_000, 500_000, emptyList(), later).reinstatedAt)
        // From the next close on, the room can no longer come back.
        val closedAt = at("2026-09-26T23:00:00Z")
        assertFalse(inHouse.roomReinstatable(noShow, closedAt, hotel, policy))
        val closed = fails("BOOKING_INVALID_STATE") { inHouse.reinstateRoom(noShow, closedAt, hotel, policy) }
        assertEquals(Booking.REINSTATE_CLOSED, closed.params["reason"])
        assertEquals("br-2", closed.params["bookingRoomId"])
        // Only a NO_SHOW room of a CHECKED_IN booking.
        assertFalse(inHouse.roomReinstatable(back, later, hotel, policy))
        fails("BOOKING_INVALID_STATE") { inHouse.reinstateRoom(back, later, hotel, policy) }
        assertFalse(confirmed.roomReinstatable(noShow, later, hotel, policy))
        fails("BOOKING_INVALID_STATE") { confirmed.reinstateRoom(noShow, later, hotel, policy) }
        // A departure already passed cannot take the room back.
        val short = booking(BookingStatus.CONFIRMED, checkIn = now.plus(Duration.ofHours(1)), checkOut = at("2026-09-26T01:00:00Z"))
        val shortInHouse = short.checkIn(at("2026-09-25T05:00:00Z"), hotel)
        val ended = fails("BOOKING_INVALID_STATE") { shortInHouse.reinstateRoom(noShow, later, hotel, policy) }
        assertEquals(Booking.STAY_ENDED, ended.params["reason"])
    }

    @Test fun `a no-show booking reports whether it can be reinstated now`() {
        val due = at("2026-09-25T23:00:00Z")
        val noShow = booking(BookingStatus.CONFIRMED, checkIn = now.plus(Duration.ofHours(1))).markNoShow(due, hotel, policy)
        assertTrue(noShow.reinstatable(at("2026-09-26T02:00:00Z"), hotel, policy))
        assertFalse(noShow.reinstatable(at("2026-09-26T23:00:00Z"), hotel, policy))
        assertFalse(booking(BookingStatus.CONFIRMED).reinstatable(now, hotel, policy))
        val short = booking(BookingStatus.CONFIRMED, checkIn = now.plus(Duration.ofHours(1)), checkOut = at("2026-09-26T01:00:00Z"))
        assertFalse(short.markNoShow(due, hotel, policy).reinstatable(at("2026-09-26T02:00:00Z"), hotel, policy))
    }

    @Test fun `a booking room's tape spans follow its own times and split at each room move`() {
        val confirmed = booking(BookingStatus.CONFIRMED, checkIn = now.plus(Duration.ofHours(1)))
        val pending = BookingRoom.pending("br-1", confirmed, "t-1", "r-1", RatePlan.DAY, 500_000, 1_000_000, emptyList(), now)
        // Not arrived: the booking's times.
        assertEquals(
            listOf(RoomStaySpan("r-1", "t-1", confirmed.checkInAt, confirmed.checkOutAt, false)),
            pending.roomSpans(confirmed, emptyList()),
        )
        // Reinstated inside an in-house booking: expected from the reinstate on.
        val reinstatedAt = at("2026-09-26T02:00:00Z")
        assertEquals(
            reinstatedAt,
            pending
                .copy(reinstatedAt = reinstatedAt)
                .roomSpans(confirmed, emptyList())
                .single()
                .from,
        )
        // Arrived late and left early: its own check-in and check-out.
        val arrived = at("2026-09-25T12:00:00Z")
        val left = at("2026-09-26T03:00:00Z")
        val out = pending.checkIn("r-1", "br-1", arrived).checkOut(left)
        assertEquals(listOf(RoomStaySpan("r-1", "t-1", arrived, left, false)), out.roomSpans(confirmed, emptyList()))
        // Moved r-1, then r-2, now in r-3: r-1 and r-2 end at the moves, r-3 starts at the last one; other rooms' moves
        // are ignored.
        val first = at("2026-09-25T20:00:00Z")
        val second = at("2026-09-26T05:00:00Z")
        val moved = pending.checkIn("r-1", "br-1", arrived).copy(roomId = "r-3", roomTypeId = "t-3")
        val moves =
            listOf(
                RoomMove("br-1", "r-2", "t-2", "r-3", "t-3", second),
                RoomMove("br-1", "r-1", "t-1", "r-2", "t-2", first),
                RoomMove("br-9", "r-1", "t-1", "r-9", "t-1", first),
            )
        assertEquals(
            listOf(
                RoomStaySpan("r-1", "t-1", arrived, first, true),
                RoomStaySpan("r-2", "t-2", first, second, true),
                RoomStaySpan("r-3", "t-3", second, confirmed.checkOutAt, false),
            ),
            moved.roomSpans(confirmed, moves),
        )
    }

    @Test fun `a room's tape name is its primary occupant, else the booker, and a purged name stays anonymised`() {
        fun occupant(
            id: String,
            guestId: String?,
            primary: Boolean,
        ) = BookingOccupant(id, "br-1", id, guestId, AgeGroup.ADULT, primary)
        val profiles = mapOf("booker" to "Tran Thi Agent", "lan" to "Nguyen Thi Lan", "minh" to "Tran Van Minh", "purged" to "")
        val room = listOf(occupant("i-2", "minh", false), occupant("i-1", "lan", true))
        // C01: the guest in the room, not the person who booked it.
        assertEquals(StayName("Nguyen Thi Lan", StayNameSource.OCCUPANT), StayName.of(room, "booker", profiles))
        // Nobody registered yet (unassigned, or a group room before check-in): the booker, marked as such.
        assertEquals(StayName("Tran Thi Agent", StayNameSource.BOOKER), StayName.of(emptyList(), "booker", profiles))
        // A companion seated without a profile does not name the room either.
        assertEquals(StayNameSource.BOOKER, StayName.of(listOf(occupant("i-3", null, true)), "booker", profiles).source)
        // A purged occupant is never relabelled with the booker's name, and a purged booker is not a name.
        assertEquals(StayName(null, StayNameSource.ANONYMISED), StayName.of(listOf(occupant("i-4", "purged", true)), "booker", profiles))
        assertEquals(StayName(null, StayNameSource.ANONYMISED), StayName.of(emptyList(), "purged", profiles))
        // No profile was read at all.
        assertEquals(StayName(null, StayNameSource.NONE), StayName.of(emptyList(), "unknown", profiles))
        assertEquals(StayName(null, StayNameSource.NONE), StayName.of(listOf(occupant("i-5", "unknown", true)), "booker", profiles))
    }

    @Test fun `stale versions are rejected with the current one`() {
        val held = booking()
        held.requireVersion(0)
        assertEquals(0L, fails("BOOKING_STALE_VERSION") { held.requireVersion(3) }.params["version"])
    }

    @Test fun `hourly and overnight intervals permit touching boundaries but reject one second overlap`() {
        val room = BookableRoom("r-1", "101", "t-1", isActive = true, statusCode = "READY")
        for (hours in listOf(2L, 14L, 24L)) {
            val interval = StayInterval(now, now.plus(Duration.ofHours(hours)))
            val next = RoomClaim("r-1", "b-1", "br-1", interval.to, interval.to.plus(Duration.ofDays(1)), inHouse = false)
            assertEquals(emptyList<UnavailableReason>(), AvailabilityRules.reasons(room, interval, listOf(next), emptyList(), now))
            assertEquals(
                listOf(UnavailableReason.BOOKED),
                AvailabilityRules.reasons(room, interval, listOf(next.copy(checkInAt = interval.to.minusSeconds(1))), emptyList(), now),
            )
            val previous = StayWindow("res-1", "r-1", now.minus(Duration.ofHours(2)), now)
            assertEquals(emptyList<UnavailableReason>(), AvailabilityRules.reasons(room, interval, emptyList(), listOf(previous), now))
            assertEquals(
                listOf(UnavailableReason.RESERVATION_STAY),
                AvailabilityRules.reasons(room, interval, emptyList(), listOf(previous.copy(expiresAt = now.plusSeconds(1))), now),
            )
        }
    }

    @Test fun `rooms are free only without an overlapping live row or stay and while active outside maintenance`() {
        val stay = StayInterval(at("2026-09-26T07:00:00Z"), at("2026-09-28T05:00:00Z"))
        val room = BookableRoom("r-1", "101", "t-1", isActive = true, statusCode = "DIRTY")
        assertEquals(emptyList<UnavailableReason>(), AvailabilityRules.reasons(room, stay, emptyList(), emptyList(), now))
        // [in, out) is half-open: a stay ending at our check-in does not collide.
        val before = RoomClaim("r-1", "b-0", "br-0", at("2026-09-25T07:00:00Z"), stay.from, inHouse = false)
        assertEquals(emptyList<UnavailableReason>(), AvailabilityRules.reasons(room, stay, listOf(before), emptyList(), now))
        val overlapping = before.copy(checkOutAt = stay.from.plusSeconds(1))
        assertEquals(listOf(UnavailableReason.BOOKED), AvailabilityRules.reasons(room, stay, listOf(overlapping), emptyList(), now))
        // Another room's claim does not count.
        assertEquals(
            emptyList<UnavailableReason>(),
            AvailabilityRules.reasons(room, stay, listOf(overlapping.copy(roomId = "r-2")), emptyList(), now),
        )
        // An in-house guest past check-out keeps the room, open-ended, until checked out.
        val overdue = RoomClaim("r-1", "b-9", "br-9", at("2026-09-20T07:00:00Z"), at("2026-09-24T05:00:00Z"), inHouse = true)
        val tonight = StayInterval(now, now.plus(Duration.ofHours(12)))
        assertEquals(listOf(UnavailableReason.BOOKED), AvailabilityRules.reasons(room, tonight, listOf(overdue), emptyList(), now))
        assertEquals(listOf(UnavailableReason.BOOKED), AvailabilityRules.reasons(room, stay, listOf(overdue), emptyList(), now))
        assertEquals(
            emptyList<UnavailableReason>(),
            AvailabilityRules.reasons(room, tonight, listOf(overdue.copy(inHouse = false)), emptyList(), now),
        )

        val window = StayWindow("res-1", "r-1", at("2026-09-27T00:00:00Z"), at("2026-09-29T00:00:00Z"))
        assertEquals(listOf(UnavailableReason.RESERVATION_STAY), AvailabilityRules.reasons(room, stay, emptyList(), listOf(window), now))
        val empty = window.copy(startsAt = window.expiresAt)
        assertFalse(empty.overlaps(stay))
        assertTrue(window.copy(startsAt = null).overlaps(stay))

        val blocked = room.copy(isActive = false, statusCode = "MAINTENANCE")
        assertEquals(
            listOf(UnavailableReason.INACTIVE, UnavailableReason.MAINTENANCE),
            AvailabilityRules.reasons(blocked, stay, emptyList(), emptyList(), now),
        )
        assertTrue(room.copy(statusCode = "READY").ready)
        assertFalse(room.ready)
    }

    @Test fun `capacity is checked per room against the room type`() {
        val type = BookableRoomType("t-1", "STD", "Standard", maxAdult = 2, maxChildren = 1, isActive = true)
        CapacityRule.require(type, listOf(AgeGroup.ADULT, AgeGroup.ADULT, AgeGroup.CHILD), "br-1")
        val failure = fails("BOOKING_ROOM_CAPACITY_EXCEEDED") { CapacityRule.require(type, List(3) { AgeGroup.ADULT }, "br-1") }
        assertEquals("br-1", failure.params["bookingRoomId"])
        assertEquals(2, failure.params["maxAdult"])
        fails("BOOKING_ROOM_CAPACITY_EXCEEDED") { CapacityRule.require(type, listOf(AgeGroup.CHILD, AgeGroup.CHILD), "br-1") }
    }

    @Test fun `rows keep the quote snapshot and only pending rows change`() {
        val held = booking()
        val row = BookingRoom.pending("br-1", held, "t-1", null, RatePlan.DAY, 500_000, 1_000_000, emptyList(), now)
        val moved = row.revised("t-1", "r-1", RatePlan.DAY, 500_000, 1_000_000, row.pricedDates, now)
        assertEquals("r-1", moved.roomId)
        assertEquals(BookingRoomStatus.CANCELLED, moved.cancelled(now).status)
        val inHouse = moved.copy(status = BookingRoomStatus.IN_HOUSE)
        assertEquals("IN_HOUSE", fails("BOOKING_INVALID_STATE") { inHouse.cancelled(now) }.params["status"])
        fails("BOOKING_INVALID_INPUT", BookingFailureKind.INVALID_INPUT) { row.copy(roomTotal = -1) }
    }

    @Test fun `codes count up per business year`() {
        assertEquals("BK26-", BookingCode.prefix(LocalDate.parse("2026-12-31")))
        assertEquals("BK26-0001", BookingCode.next("BK26-", 0))
        assertEquals("BK26-10000", BookingCode.next("BK26-", 9_999))
    }

    @Test fun `business states are computed on the business day`() {
        fun claim(
            checkIn: String,
            checkOut: String,
            inHouse: Boolean,
        ) = RoomClaim("r-1", "b", "br", at(checkIn), at(checkOut), inHouse)
        // Today is 2026-09-25 in +07:00; now is 10:00.
        assertEquals(
            setOf(RoomBusinessState.ARRIVING),
            RoomBusinessStates.of(listOf(claim("2026-09-25T07:00:00Z", "2026-09-27T05:00:00Z", false)), hotel, now),
        )
        assertEquals(
            setOf(RoomBusinessState.RESERVED),
            RoomBusinessStates.of(listOf(claim("2026-09-25T02:00:00Z", "2026-09-27T05:00:00Z", false)), hotel, now),
        )
        assertEquals(
            setOf(RoomBusinessState.DEPARTING),
            RoomBusinessStates.of(listOf(claim("2026-09-23T07:00:00Z", "2026-09-25T05:00:00Z", true)), hotel, now),
        )
        assertEquals(
            setOf(RoomBusinessState.OVERDUE),
            RoomBusinessStates.of(listOf(claim("2026-09-23T07:00:00Z", "2026-09-25T02:00:00Z", true)), hotel, now),
        )
        assertEquals(
            emptySet<RoomBusinessState>(),
            RoomBusinessStates.of(listOf(claim("2026-09-26T07:00:00Z", "2026-09-27T05:00:00Z", false)), hotel, now),
        )
        assertEquals(
            RoomBusinessState.ARRIVING,
            BookingAttentionStates.of(
                BookingAttentionClaim(
                    "br-unassigned",
                    null,
                    at("2026-09-25T07:00:00Z"),
                    at("2026-09-27T05:00:00Z"),
                    false,
                ),
                hotel,
                now,
            ),
        )
    }

    @Test fun `occupancy spreads room revenue over the nights and counts movements by date`() {
        val from = LocalDate.parse("2026-09-25")
        val stay =
            OccupancyBooking(
                BookingStatus.CHECKED_IN,
                at("2026-09-25T07:00:00Z"),
                at("2026-09-28T05:00:00Z"),
                at("2026-09-25T08:00:00Z"),
                null,
                null,
                null,
                listOf(OccupancyRoom(BookingRoomStatus.IN_HOUSE, 1_000_000)),
            )
        val pending =
            OccupancyBooking(
                BookingStatus.CONFIRMED,
                at("2026-09-26T07:00:00Z"),
                at("2026-09-27T05:00:00Z"),
                null,
                null,
                null,
                null,
                listOf(OccupancyRoom(BookingRoomStatus.PENDING, 400_000), OccupancyRoom(BookingRoomStatus.CANCELLED, 900_000)),
            )
        val hourly = pending.copy(checkInAt = at("2026-09-25T04:00:00Z"), checkOutAt = at("2026-09-25T07:00:00Z"))
        val cancelled = pending.copy(status = BookingStatus.CANCELLED, cancelledAt = at("2026-09-25T09:00:00Z"))
        val noShow = pending.copy(status = BookingStatus.NO_SHOW, noShowAt = at("2026-09-27T00:00:00Z"))
        val days = OccupancyCalculator.days(listOf(stay, pending, hourly, cancelled, noShow), from, from.plusDays(3), hotel)
        assertEquals(listOf(1, 1, 1, 0), days.map { it.roomNightsSold })
        assertEquals(listOf(333_333L, 333_333L, 333_334L, 0L), days.map { it.roomRevenueSold })
        assertEquals(listOf(0, 1, 0, 0), days.map { it.roomNightsConfirmed })
        assertEquals(listOf(0L, 400_000L, 0L, 0L), days.map { it.roomRevenueConfirmed })
        assertEquals(listOf(2, 1, 0, 0), days.map { it.arrivals })
        assertEquals(listOf(1, 0, 1, 1), days.map { it.departures })
        assertEquals(listOf(1, 0, 0, 0), days.map { it.cancellations })
        assertEquals(listOf(0, 0, 1, 0), days.map { it.noShows })
    }

    @Test fun `rooms sold count each physical room once a date and keep day use apart`() {
        val from = LocalDate.parse("2026-09-25")
        val next = from.plusDays(1)

        fun sold(
            status: BookingStatus,
            vararg rooms: OccupancyRoom,
        ) = OccupancyBooking(status, at("2026-09-25T07:00:00Z"), at("2026-09-27T05:00:00Z"), null, null, null, null, rooms.toList())
        val days =
            OccupancyCalculator.days(
                listOf(
                    // Left early but still priced on the 26th, when room r-1 was sold again.
                    sold(
                        BookingStatus.CHECKED_OUT,
                        OccupancyRoom(
                            BookingRoomStatus.CHECKED_OUT,
                            1_000_000,
                            RatePlan.DAY,
                            listOf(PricedDate(from, 500_000), PricedDate(next, 500_000)),
                            "r-1",
                        ),
                    ),
                    sold(
                        BookingStatus.CHECKED_IN,
                        OccupancyRoom(BookingRoomStatus.IN_HOUSE, 600_000, RatePlan.DAY, listOf(PricedDate(next, 600_000)), "r-1"),
                    ),
                    // Moved from r-2 to r-3: each night counts the room that hosted it.
                    sold(
                        BookingStatus.CHECKED_IN,
                        OccupancyRoom(
                            BookingRoomStatus.IN_HOUSE,
                            800_000,
                            RatePlan.DAY,
                            listOf(PricedDate(from, 400_000, "r-2", "rt-1"), PricedDate(next, 400_000, "r-3", "rt-1")),
                            "r-3",
                        ),
                    ),
                    // Day use in r-2 on the 26th: no room sold, its own count and revenue.
                    sold(
                        BookingStatus.CHECKED_IN,
                        OccupancyRoom(BookingRoomStatus.IN_HOUSE, 150_000, RatePlan.HOUR, listOf(PricedDate(next, 150_000)), "r-2"),
                    ),
                ),
                from,
                next,
                hotel,
            )
        assertEquals(listOf(2, 2), days.map { it.roomNightsSold })
        assertEquals(listOf(900_000L, 1_500_000L), days.map { it.roomRevenueSold })
        assertEquals(listOf(0, 1), days.map { it.dayUseSold })
        assertEquals(listOf(0L, 150_000L), days.map { it.dayUseRevenue })
    }

    @Test fun `sold room revenue follows the priced dates and day use counts on its date`() {
        val stay =
            OccupancyBooking(
                BookingStatus.CHECKED_OUT,
                at("2026-09-25T07:00:00Z"),
                at("2026-09-28T05:00:00Z"),
                at("2026-09-25T08:00:00Z"),
                at("2026-09-28T04:00:00Z"),
                null,
                null,
                emptyList(),
            )
        val priced = listOf(PricedDate(LocalDate.parse("2026-09-25"), 500_000), PricedDate(LocalDate.parse("2026-09-26"), 700_000))
        assertEquals(
            priced,
            OccupancyCalculator.soldRevenue(stay, OccupancyRoom(BookingRoomStatus.CHECKED_OUT, 1_200_000, RatePlan.DAY, priced), hotel),
        )
        // Rows priced before per-date pricing spread their total over the nights, the remainder on the last one.
        assertEquals(
            listOf(333_333L, 333_333L, 333_334L),
            OccupancyCalculator.soldRevenue(stay, OccupancyRoom(BookingRoomStatus.CHECKED_OUT, 1_000_000), hotel).map { it.amount },
        )
        // A day-use stay has no night but its revenue is rooms revenue of its date (USALI).
        val dayUse = stay.copy(checkInAt = at("2026-09-25T03:00:00Z"), checkOutAt = at("2026-09-25T06:00:00Z"))
        assertEquals(
            listOf(PricedDate(LocalDate.parse("2026-09-25"), 150_000)),
            OccupancyCalculator.soldRevenue(dayUse, OccupancyRoom(BookingRoomStatus.CHECKED_OUT, 150_000, RatePlan.HOUR), hotel),
        )
        // Rows never sold earn nothing.
        assertEquals(
            emptyList<PricedDate>(),
            OccupancyCalculator.soldRevenue(stay, OccupancyRoom(BookingRoomStatus.NO_SHOW, 500_000), hotel),
        )
    }
}
