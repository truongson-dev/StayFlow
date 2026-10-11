package com.diid.stayflow.booking.domain.model

import com.diid.stayflow.booking.domain.exception.BookingInvalidInputReason
import com.diid.stayflow.booking.domain.exception.conflict
import com.diid.stayflow.booking.domain.exception.invalid
import com.diid.stayflow.booking.domain.exception.invalidField
import java.time.Duration
import java.time.Instant
import java.time.LocalDate

/**
 * A commercial booking (contract 03 §1). Every transition returns the next version; the repository writes it only
 * over the version it was read at.
 */
data class Booking(
    val id: String,
    val accommodationId: String,
    val code: String,
    val bookerGuestId: String,
    val source: BookingSource,
    val status: BookingStatus,
    val checkInAt: Instant,
    val checkOutAt: Instant,
    val voucherCode: String?,
    val holdExpiresAt: Instant?,
    val note: String?,
    val cancelReason: String?,
    val confirmedAt: Instant?,
    val checkedInAt: Instant?,
    val checkedOutAt: Instant?,
    val cancelledAt: Instant?,
    val noShowAt: Instant?,
    val createdBy: BookingActorRef,
    val version: Long,
    val createdAt: Instant,
    val updatedAt: Instant,
    val bookingForOther: Boolean = false,
    val stayingGuestId: String? = null,
    /** The first room check-in fixes how the group pays; only reversing that check-in opens it again. */
    val folioLockedAt: Instant? = null,
) {
    init {
        if (bookingForOther && stayingGuestId == null) invalidField("stayingGuest", "An intended guest is required")
        if (!checkOutAt.isAfter(checkInAt)) {
            invalidField("checkOut", "Check-out must be after check-in", BookingInvalidInputReason.CHECK_OUT_MUST_BE_AFTER_CHECK_IN)
        }
        if (note != null && note.length > NOTE_MAX) invalidField("note", "note is too long")
    }

    fun requireStatus(vararg allowed: BookingStatus) {
        if (status !in allowed) invalidState()
    }

    fun invalidState(): Nothing = conflict("Booking is $status", "BOOKING_INVALID_STATE", mapOf("status" to status.name))

    /** Optimistic concurrency of contract 00 §2 for client edits. */
    fun requireVersion(expected: Long) {
        if (expected != version) conflict("Booking changed; reload it", "BOOKING_STALE_VERSION", mapOf("version" to version))
    }

    fun holdExpired(now: Instant) = status == BookingStatus.HOLD && holdExpiresAt != null && !holdExpiresAt.isAfter(now)

    /** In house past its check-out time (contract 03 §3 `OVERDUE`): the guest has not left yet. */
    fun overdue(now: Instant) = status == BookingStatus.CHECKED_IN && !now.isBefore(checkOutAt)

    /** An expired hold only waits for the expiry job (or a cancel); it is never revived or edited. */
    private fun requireLiveHold(now: Instant) {
        if (holdExpired(now)) {
            conflict("The hold has expired", "BOOKING_INVALID_STATE", mapOf("status" to status.name, "reason" to HOLD_EXPIRED))
        }
    }

    /** HOLD → CONFIRMED; a hold past its expiry waits for the job instead of being revived. */
    fun confirm(now: Instant): Booking {
        requireStatus(BookingStatus.HOLD)
        requireLiveHold(now)
        return next(now).copy(status = BookingStatus.CONFIRMED, confirmedAt = now, holdExpiresAt = null)
    }

    /** Manual cancellation of a HOLD or CONFIRMED booking; payments do not block it (decision C1). */
    fun cancel(
        reason: String,
        now: Instant,
    ): Booking {
        requireStatus(BookingStatus.HOLD, BookingStatus.CONFIRMED)
        return next(now).copy(status = BookingStatus.CANCELLED, cancelReason = reason, cancelledAt = now)
    }

    /** Job: HOLD past `hold_expires_at` → CANCELLED with reason `HOLD_EXPIRED`. */
    fun expire(now: Instant): Booking {
        if (!holdExpired(now)) invalidState()
        return next(now).copy(status = BookingStatus.CANCELLED, cancelReason = HOLD_EXPIRED, cancelledAt = now)
    }

    /**
     * B36: a guest may still arrive until the business day of the arrival closes, so nobody is a no-show before the
     * accommodation's business-day close (`finance.cash_shift_mode.businessDayClosesAt`, the next morning) that ends the
     * business date of [checkInAt]. OPERA Cloud posts no-shows at its end of day and Mews at its business day's end, never
     * on the evening of the arrival.
     */
    fun noShowFrom(
        accommodation: BookingAccommodation,
        policy: BookingHoldPolicy,
    ): Instant =
        accommodation.businessDayClose(
            accommodation.businessDate(checkInAt, policy.businessDayClosesAt),
            policy.businessDayClosesAt,
        )

    /** CONFIRMED, no room checked in, and the arrival's business day closed ([noShowFrom]). */
    fun noShowDue(
        now: Instant,
        accommodation: BookingAccommodation,
        policy: BookingHoldPolicy,
    ) = status == BookingStatus.CONFIRMED &&
        checkedInAt == null &&
        !noShowFrom(accommodation, policy).isAfter(now)

    fun markNoShow(
        now: Instant,
        accommodation: BookingAccommodation,
        policy: BookingHoldPolicy,
    ): Booking {
        if (!noShowDue(now, accommodation, policy)) invalidState()
        return next(now).copy(status = BookingStatus.NO_SHOW, noShowAt = now)
    }

    /** CHECKED_IN and the arrival's business day closed ([noShowFrom]): rooms still PENDING are no-shows. */
    fun pendingRoomsNoShowDue(
        now: Instant,
        accommodation: BookingAccommodation,
        policy: BookingHoldPolicy,
    ) = status == BookingStatus.CHECKED_IN &&
        !noShowFrom(accommodation, policy).isAfter(now)

    /**
     * [row] of a CHECKED_IN booking is a no-show once the business day of its own expected arrival closed: the booking's
     * arrival, or for a room reinstated after a no-show (B79) the time it was reinstated, so it is never marked again
     * on the business date the desk brought it back.
     */
    fun roomNoShowDue(
        row: BookingRoom,
        now: Instant,
        accommodation: BookingAccommodation,
        policy: BookingHoldPolicy,
    ): Boolean {
        if (status != BookingStatus.CHECKED_IN || row.status != BookingRoomStatus.PENDING) return false
        val closesAt = policy.businessDayClosesAt
        val arrival = row.reinstatedAt ?: checkInAt
        return !accommodation.businessDayClose(accommodation.businessDate(arrival, closesAt), closesAt).isAfter(now)
    }

    /** The booking stays CHECKED_IN while its rooms still PENDING become NO_SHOW. */
    fun markPendingRoomsNoShow(
        now: Instant,
        accommodation: BookingAccommodation,
        policy: BookingHoldPolicy,
    ): Booking {
        if (!pendingRoomsNoShowDue(now, accommodation, policy)) invalidState()
        return next(now)
    }

    /**
     * NO_SHOW → CONFIRMED (B36), as OPERA Cloud reinstates a no-show: only during the business date the no-show was
     * posted in (until the next business-day close, `reason` `REINSTATE_CLOSED` after it) and while the departure is still
     * ahead (`STAY_ENDED`). The arrival moves to now; the departure is kept.
     */
    fun reinstate(
        now: Instant,
        accommodation: BookingAccommodation,
        policy: BookingHoldPolicy,
    ): Booking {
        requireStatus(BookingStatus.NO_SHOW)
        requireReinstateOpen(noShowAt, now, accommodation, policy, mapOf("status" to status.name))
        return next(now).copy(status = BookingStatus.CONFIRMED, checkInAt = now, noShowAt = null)
    }

    /** B88: [reinstate] would be allowed now; the desk shows its action from this flag instead of its own date math. */
    fun reinstatable(
        now: Instant,
        accommodation: BookingAccommodation,
        policy: BookingHoldPolicy,
    ) = status == BookingStatus.NO_SHOW && reinstateOpen(noShowAt, now, accommodation, policy) && checkOutAt.isAfter(now)

    /** B79: [reinstateRoom] would be allowed now for [row]. */
    fun roomReinstatable(
        row: BookingRoom,
        now: Instant,
        accommodation: BookingAccommodation,
        policy: BookingHoldPolicy,
    ) = status == BookingStatus.CHECKED_IN &&
        row.status == BookingRoomStatus.NO_SHOW &&
        reinstateOpen(row.noShowAt, now, accommodation, policy) &&
        checkOutAt.isAfter(now)

    /**
     * B79, OPERA Cloud reinstate of one no-show room of an in-house booking: [row] NO_SHOW goes back to PENDING (the
     * caller re-prices it) under the same rules as [reinstate], judged by the row's own no-show: only on the business
     * date it was posted (`REINSTATE_CLOSED`) and while the departure is still ahead (`STAY_ENDED`). The booking stays
     * CHECKED_IN with the next version.
     */
    fun reinstateRoom(
        row: BookingRoom,
        now: Instant,
        accommodation: BookingAccommodation,
        policy: BookingHoldPolicy,
    ): Booking {
        requireStatus(BookingStatus.CHECKED_IN)
        if (row.status != BookingRoomStatus.NO_SHOW) {
            conflict(
                "Booking room is ${row.status}",
                "BOOKING_INVALID_STATE",
                mapOf("status" to row.status.name, "bookingRoomId" to row.id),
            )
        }
        requireReinstateOpen(row.noShowAt, now, accommodation, policy, mapOf("status" to row.status.name, "bookingRoomId" to row.id))
        return next(now)
    }

    /** [postedAt] (a no-show, or a check-in to reverse) falls in the business date [now] belongs to, which closes at the policy hour. */
    private fun reinstateOpen(
        postedAt: Instant?,
        now: Instant,
        accommodation: BookingAccommodation,
        policy: BookingHoldPolicy,
    ): Boolean {
        val closesAt = policy.businessDayClosesAt
        return postedAt != null && accommodation.businessDate(postedAt, closesAt) == accommodation.businessDate(now, closesAt)
    }

    private fun requireReinstateOpen(
        postedAt: Instant?,
        now: Instant,
        accommodation: BookingAccommodation,
        policy: BookingHoldPolicy,
        params: Map<String, Any>,
    ) {
        if (!reinstateOpen(postedAt, now, accommodation, policy)) {
            conflict(
                "A no-show can only be reinstated on the business date it was posted",
                "BOOKING_INVALID_STATE",
                params + ("reason" to REINSTATE_CLOSED),
            )
        }
        if (!checkOutAt.isAfter(now)) {
            conflict("The stay has already ended", "BOOKING_INVALID_STATE", params + ("reason" to STAY_ENDED))
        }
    }

    /** Edit of a HOLD or CONFIRMED booking; the caller re-prices when dates, rooms or voucher change. */
    fun revise(
        checkIn: Instant,
        checkOut: Instant,
        source: BookingSource,
        note: String?,
        voucherCode: String?,
        now: Instant,
    ): Booking {
        requireStatus(BookingStatus.HOLD, BookingStatus.CONFIRMED)
        requireLiveHold(now)
        if (checkIn != checkInAt) requireCheckInNotPast(checkIn, now)
        return next(now).copy(checkInAt = checkIn, checkOutAt = checkOut, source = source, note = note, voucherCode = voucherCode)
    }

    /**
     * A room checks in (contract 03 §3 step 1/6): CONFIRMED → CHECKED_IN on the first room, later rooms keep CHECKED_IN.
     * A stay whose check-out has passed cannot start. Check-in opens on the arrival date in the accommodation's time
     * zone (earlier that day is an early check-in); an earlier arrival moves the booking's check-in first, so the
     * extra nights are priced and the room type's capacity is checked again.
     */
    fun checkIn(
        now: Instant,
        accommodation: BookingAccommodation,
    ): Booking {
        requireStatus(BookingStatus.CONFIRMED, BookingStatus.CHECKED_IN)
        if (!checkOutAt.isAfter(now)) {
            conflict("The stay has already ended", "BOOKING_INVALID_STATE", mapOf("status" to status.name, "reason" to STAY_ENDED))
        }
        if (beforeArrival(now, accommodation)) {
            conflict(
                "Check-in opens on the arrival date",
                "BOOKING_INVALID_STATE",
                mapOf("status" to status.name, "reason" to BEFORE_ARRIVAL, "arrivalDate" to accommodation.dateOf(checkInAt).toString()),
            )
        }
        val next = next(now).copy(folioLockedAt = folioLockedAt ?: now)
        return if (status == BookingStatus.CONFIRMED) next.copy(status = BookingStatus.CHECKED_IN, checkedInAt = now) else next
    }

    /** Before the arrival date (accommodation time zone) no room checks in: [checkIn] answers `BEFORE_ARRIVAL`. */
    fun beforeArrival(
        now: Instant,
        accommodation: BookingAccommodation,
    ) = accommodation.today(now).isBefore(accommodation.dateOf(checkInAt))

    /** A room of this booking may check in at [now], as [checkIn] allows: CONFIRMED or CHECKED_IN, arrived, not ended. */
    fun checkInOpen(
        now: Instant,
        accommodation: BookingAccommodation,
    ) = (status == BookingStatus.CONFIRMED || status == BookingStatus.CHECKED_IN) &&
        checkOutAt.isAfter(now) &&
        !beforeArrival(now, accommodation)

    /** CHECKED_IN edits (contract 03 §3): the check-out only moves later, the note changes freely. */
    fun reviseInHouse(
        checkOut: Instant,
        note: String?,
        now: Instant,
    ): Booking {
        requireStatus(BookingStatus.CHECKED_IN)
        if (checkOut != checkOutAt) {
            if (checkOut.isBefore(checkOutAt)) {
                invalidField("checkOut", "An in-house stay can only be extended", BookingInvalidInputReason.IN_HOUSE_STAY_CAN_ONLY_EXTEND)
            }
            if (!checkOut.isAfter(now)) {
                invalidField("checkOut", "Check-out must be in the future", BookingInvalidInputReason.CHECK_OUT_MUST_BE_IN_FUTURE)
            }
        }
        return next(now).copy(checkOutAt = checkOut, note = note)
    }

    /**
     * Checkout finalize: CHECKED_IN → CHECKED_OUT. An early departure (B30, OPERA "Early Departure") moves the
     * check-out to [now], so the stay ends when the guest left and reports count the actual departure. B84: that holds
     * before the booked check-in too (a guest checked in early who leaves before it); the check-in then moves to the
     * actual arrival so the stay keeps a length.
     */
    fun checkOut(now: Instant): Booking {
        requireStatus(BookingStatus.CHECKED_IN)
        val out = next(now).copy(status = BookingStatus.CHECKED_OUT, checkedOutAt = now)
        if (!now.isBefore(checkOutAt)) return out
        if (now.isAfter(checkInAt)) return out.copy(checkOutAt = now)
        val arrival = checkedInAt?.takeIf { it.isBefore(now) } ?: return out
        return out.copy(checkInAt = arrival, checkOutAt = now)
    }

    /** One room of the CHECKED_IN booking checks out while others stay (B40); the booking stays CHECKED_IN. */
    fun checkOutRoom(now: Instant): Booking {
        requireStatus(BookingStatus.CHECKED_IN)
        return next(now)
    }

    /**
     * OPERA Cloud Reverse Check In of the in-house [row] (one of [rows]), as when a room was checked in by mistake: only on
     * the business date it checked in (`reason` `REVERSE_CLOSED` once that business day closed) and before the stay ended
     * (`STAY_ENDED`). The booking goes back to CONFIRMED (Due In) when no other room is or was in house; otherwise it stays
     * CHECKED_IN with the next version.
     */
    fun reverseCheckIn(
        row: BookingRoom,
        rows: List<BookingRoom>,
        now: Instant,
        accommodation: BookingAccommodation,
        policy: BookingHoldPolicy,
    ): Booking {
        requireStatus(BookingStatus.CHECKED_IN)
        row.requireInHouse()
        val params = mapOf("status" to row.status.name, "bookingRoomId" to row.id)
        if (!reinstateOpen(row.checkedInAt, now, accommodation, policy)) {
            conflict(
                "A check-in can only be reversed on the business date it was made",
                "BOOKING_INVALID_STATE",
                params + ("reason" to REVERSE_CLOSED),
            )
        }
        if (!checkOutAt.isAfter(now)) conflict("The stay has already ended", "BOOKING_INVALID_STATE", params + ("reason" to STAY_ENDED))
        val next = next(now)
        val stayed = rows.any { it.id != row.id && (it.status == BookingRoomStatus.IN_HOUSE || it.status == BookingRoomStatus.CHECKED_OUT) }
        return if (stayed) next else next.copy(status = BookingStatus.CONFIRMED, checkedInAt = null, folioLockedAt = null)
    }

    /**
     * The stay [row] gave up by [BookingRoom.reverseCheckIn]: it holds no stay any more and expires with this booking's
     * check-out. Only a PENDING row of this booking without a stay releases one.
     */
    fun releasedStay(row: BookingRoom): ReleasedStay {
        require(row.bookingId == id && row.accommodationId == accommodationId) { "The row belongs to another booking" }
        row.requirePending()
        require(row.reservationId == null) { "A released row has no stay" }
        return ReleasedStay(accommodationId, row.id, checkOutAt)
    }

    /** [reverseCheckIn] of [row] passes its date rules now; the desk shows its action from this flag (B88 pattern). */
    fun checkInReversible(
        row: BookingRoom,
        now: Instant,
        accommodation: BookingAccommodation,
        policy: BookingHoldPolicy,
    ) = status == BookingStatus.CHECKED_IN &&
        row.status == BookingRoomStatus.IN_HOUSE &&
        row.checkoutRequestedAt == null &&
        reinstateOpen(row.checkedInAt, now, accommodation, policy) &&
        checkOutAt.isAfter(now)

    /** An in-house room moves to another room (B39); an overdue stay checks out instead (`reason = STAY_ENDED`). */
    fun moveRoom(now: Instant): Booking {
        requireStatus(BookingStatus.CHECKED_IN)
        if (overdue(now)) {
            conflict("The stay has already ended", "BOOKING_INVALID_STATE", mapOf("status" to status.name, "reason" to STAY_ENDED))
        }
        return next(now)
    }

    /** Business columns for `booking_history.detail`; never names, documents or free text. */
    fun snapshot(): Map<String, Any?> =
        mapOf(
            "status" to status.name,
            "source" to source.name,
            "checkIn" to checkInAt.toString(),
            "checkOut" to checkOutAt.toString(),
            "voucherCode" to voucherCode,
            "holdExpiresAt" to holdExpiresAt?.toString(),
        )

    private fun next(now: Instant) = copy(version = version + 1, updatedAt = now)

    companion object {
        const val NOTE_MAX = 500
        const val HOLD_EXPIRED = "HOLD_EXPIRED"
        const val STAY_ENDED = "STAY_ENDED"
        const val BEFORE_ARRIVAL = "BEFORE_ARRIVAL"
        const val REINSTATE_CLOSED = "REINSTATE_CLOSED"
        const val REVERSE_CLOSED = "REVERSE_CLOSED"
        val CHECK_IN_GRACE: Duration = Duration.ofMinutes(15)

        /** Contract 03 §3: a new or moved check-in may lie at most 15 minutes in the past. */
        fun requireCheckInNotPast(
            checkIn: Instant,
            now: Instant,
        ) {
            if (checkIn.isBefore(now.minus(CHECK_IN_GRACE))) {
                invalid("Check-in is in the past", "BOOKING_CHECK_IN_IN_PAST", mapOf("field" to "checkIn"))
            }
        }

        /** A new booking is HOLD until `now + holdMinutes`, or CONFIRMED at once. */
        fun create(
            id: String,
            accommodationId: String,
            code: String,
            bookerGuestId: String,
            source: BookingSource,
            status: BookingStatus,
            checkIn: Instant,
            checkOut: Instant,
            voucherCode: String?,
            note: String?,
            hold: BookingHoldPolicy,
            actor: BookingActorRef,
            now: Instant,
        ): Booking {
            if (status != BookingStatus.HOLD &&
                status != BookingStatus.CONFIRMED
            ) {
                invalidField("status", "A booking starts as HOLD or CONFIRMED")
            }
            requireCheckInNotPast(checkIn, now)
            val held = status == BookingStatus.HOLD
            return Booking(
                id,
                accommodationId,
                code,
                bookerGuestId,
                source,
                status,
                checkIn,
                checkOut,
                voucherCode,
                if (held) now.plus(Duration.ofMinutes(hold.holdMinutes.toLong())) else null,
                note,
                null,
                if (held) null else now,
                null,
                null,
                null,
                null,
                actor,
                0,
                now,
                now,
            )
        }
    }
}

/**
 * One room of a booking = one stay (Q16); amounts are the quote snapshot and [pricedDates] its per-date breakdown
 * (empty only for a row priced before the breakdown existed). [noShowAt] is when a NO_SHOW row turned no-show;
 * [reinstatedAt] is when a row of an in-house booking was reinstated (B79), its expected arrival from then on.
 * [checkoutRequestedAt] is a pending guest request to check this room out alone (B73).
 */
data class BookingRoom(
    val id: String,
    val accommodationId: String,
    val bookingId: String,
    val roomTypeId: String,
    val roomId: String?,
    val ratePlan: RatePlan,
    val baseAmount: Long,
    val roomTotal: Long,
    val status: BookingRoomStatus,
    val reservationId: String?,
    val checkedInAt: Instant?,
    val checkedOutAt: Instant?,
    val createdAt: Instant,
    val updatedAt: Instant,
    val pricedDates: List<PricedDate> = emptyList(),
    val noShowAt: Instant? = null,
    val reinstatedAt: Instant? = null,
    val checkoutRequestedAt: Instant? = null,
) {
    init {
        if (baseAmount < 0 || roomTotal < 0) invalid("Room amounts must not be negative")
    }

    /**
     * B73: the guest of this IN_HOUSE row asked to check out while other rooms of the booking stay; the first request
     * keeps its time.
     */
    fun checkoutRequested(now: Instant): BookingRoom {
        requireInHouse()
        return if (checkoutRequestedAt != null) this else copy(checkoutRequestedAt = now, updatedAt = now)
    }

    /** B73: the desk cancelled the checkout; the row stays in house without a request. */
    fun checkoutRequestCancelled(now: Instant): BookingRoom =
        if (checkoutRequestedAt == null) this else copy(checkoutRequestedAt = null, updatedAt = now)

    fun requirePending() {
        if (status != BookingRoomStatus.PENDING) {
            conflict("Booking room is $status", "BOOKING_INVALID_STATE", mapOf("status" to status.name, "bookingRoomId" to id))
        }
    }

    private fun requireLive() {
        if (!status.live) {
            conflict("Booking room is $status", "BOOKING_INVALID_STATE", mapOf("status" to status.name, "bookingRoomId" to id))
        }
    }

    /** New type, room, plan and quote snapshot of a PENDING row. */
    fun revised(
        roomTypeId: String,
        roomId: String?,
        ratePlan: RatePlan,
        baseAmount: Long,
        roomTotal: Long,
        pricedDates: List<PricedDate>,
        now: Instant,
    ): BookingRoom {
        requirePending()
        return copy(
            roomTypeId = roomTypeId,
            roomId = roomId,
            ratePlan = ratePlan,
            baseAmount = baseAmount,
            roomTotal = roomTotal,
            pricedDates = pricedDates,
            updatedAt = now,
        )
    }

    /** New quote snapshot of a PENDING or IN_HOUSE row whose stay was shortened; a night slept before a move keeps its room. */
    fun repriced(
        ratePlan: RatePlan,
        baseAmount: Long,
        roomTotal: Long,
        pricedDates: List<PricedDate>,
        now: Instant,
    ): BookingRoom {
        requireLive()
        val hosts = this.pricedDates.filter { it.roomTypeId != null }.associateBy { it.date }
        val dates = pricedDates.map { date -> hosts[date.date]?.let { date.copy(roomId = it.roomId, roomTypeId = it.roomTypeId) } ?: date }
        return copy(ratePlan = ratePlan, baseAmount = baseAmount, roomTotal = roomTotal, pricedDates = dates, updatedAt = now)
    }

    /**
     * Reports' split of this row by the room type that hosted each priced date: nights slept before a room move count
     * for the old type, the rest for [roomTypeId]. A row without a per-date price counts whole for [roomTypeId].
     */
    fun byRoomType(): Map<String, OccupancyRoom> {
        val parts = pricedDates.groupBy { it.roomTypeOf(this) }
        val whole = parts.size <= 1
        if (whole) return mapOf((parts.keys.firstOrNull() ?: roomTypeId) to OccupancyRoom(status, roomTotal, ratePlan, pricedDates, roomId))
        return parts.mapValues { (_, dates) -> OccupancyRoom(status, dates.sumOf { it.amount }, ratePlan, dates, roomId) }
    }

    /**
     * A PENDING or IN_HOUSE row whose stay was extended: the dates already priced keep their price and [addedDates]
     * (what pricing quoted for the added part, summing to [addedTotal]) are added on top.
     */
    fun extended(
        addedBase: Long,
        addedTotal: Long,
        addedDates: List<PricedDate>,
        now: Instant,
    ): BookingRoom {
        requireLive()
        return copy(
            baseAmount = Math.addExact(baseAmount, addedBase),
            roomTotal = Math.addExact(roomTotal, addedTotal),
            pricedDates = PricedDate.merge(pricedDates + addedDates),
            updatedAt = now,
        )
    }

    /** PENDING → IN_HOUSE in [roomId] (the assigned room or another of the same type) under its reservation stay. */
    fun checkIn(
        roomId: String,
        reservationId: String,
        now: Instant,
    ): BookingRoom {
        requirePending()
        return copy(roomId = roomId, status = BookingRoomStatus.IN_HOUSE, reservationId = reservationId, checkedInAt = now, updatedAt = now)
    }

    /**
     * Reverse Check In (OPERA Cloud): IN_HOUSE → PENDING, Due In again in the room it holds (OPERA keeps the assigned
     * room); its stay and any guest request to leave are gone.
     */
    fun reverseCheckIn(now: Instant): BookingRoom {
        requireInHouse()
        return copy(
            status = BookingRoomStatus.PENDING,
            reservationId = null,
            checkedInAt = null,
            checkoutRequestedAt = null,
            updatedAt = now,
        )
    }

    /** IN_HOUSE → CHECKED_OUT at finalize or at the check-out of this room alone. */
    fun checkOut(now: Instant): BookingRoom {
        requireInHouse()
        return copy(status = BookingRoomStatus.CHECKED_OUT, checkedOutAt = now, updatedAt = now)
    }

    fun requireInHouse() {
        if (status != BookingRoomStatus.IN_HOUSE) {
            conflict("Booking room is $status", "BOOKING_INVALID_STATE", mapOf("status" to status.name, "bookingRoomId" to id))
        }
    }

    /**
     * B30 early departure: the row as its guest leaves on [today] (business date). A DAY or OVERNIGHT row keeps the
     * priced dates before [today], at least its first, and drops the later ones with their price; [baseAmount] shrinks
     * in proportion. An HOUR row (priced for its booked block) and a row priced before the breakdown are unchanged.
     */
    fun departing(
        today: LocalDate,
        now: Instant,
    ): BookingRoom {
        val original = StayPrice(ratePlan, baseAmount, roomTotal, pricedDates)
        val settled = original.departing(today)
        if (settled == original) return this
        return copy(baseAmount = settled.baseAmount, roomTotal = settled.total, pricedDates = settled.dates, updatedAt = now)
    }

    /**
     * The row as its checkout is cancelled and the guest stays on: the nights it was charged past the booked departure on
     * [departureDate] are dropped again, with their price (the stay is extended, or left, from there).
     */
    fun withoutOverdue(
        departureDate: LocalDate,
        now: Instant,
    ): BookingRoom {
        val original = StayPrice(ratePlan, baseAmount, roomTotal, pricedDates)
        val settled = original.withoutOverdue(departureDate)
        if (settled == original) return this
        return copy(baseAmount = settled.baseAmount, roomTotal = settled.total, pricedDates = settled.dates, updatedAt = now)
    }

    /**
     * The first business date before [end] a nightly row slept without a price: an earlier [departing] dropped it and the
     * guest stayed on. Null when every date up to [end] is priced (always so for a row never cut short).
     */
    fun unpricedFrom(end: LocalDate): LocalDate? {
        if (ratePlan == RatePlan.HOUR || pricedDates.isEmpty()) return null
        return pricedDates
            .last()
            .date
            .plusDays(1)
            .takeIf { it.isBefore(end) }
    }

    /** The priced dates before [today] with their share of [baseAmount]: what a room move keeps of the old price. */
    fun pricedBefore(today: LocalDate): Pair<Long, List<PricedDate>> {
        val kept = pricedDates.filter { it.date.isBefore(today) }
        val base = if (pricedDates.isEmpty()) 0 else Math.multiplyExact(baseAmount, kept.size.toLong()) / pricedDates.size
        return base to kept
    }

    /**
     * B39 room move with the rate kept: the in-house row now holds [roomId] of [roomTypeId]; its price is unchanged. The
     * nights slept before [today] (business date of the move) stay with the room that hosted them, so reports count
     * only the nights from the move on for the new room.
     */
    fun moved(
        roomTypeId: String,
        roomId: String,
        today: LocalDate,
        now: Instant,
    ): BookingRoom {
        requireInHouse()
        return copy(roomTypeId = roomTypeId, roomId = roomId, pricedDates = hosted(pricedDates, today), updatedAt = now)
    }

    /** B39 room move with a new price: [moved] plus the quote snapshot of the kept and re-quoted dates. */
    fun movedRerated(
        roomTypeId: String,
        roomId: String,
        baseAmount: Long,
        roomTotal: Long,
        pricedDates: List<PricedDate>,
        today: LocalDate,
        now: Instant,
    ): BookingRoom =
        moved(roomTypeId, roomId, today, now).copy(
            baseAmount = baseAmount,
            roomTotal = roomTotal,
            pricedDates = PricedDate.merge(hosted(pricedDates, today)),
        )

    /** [dates] before [today] not yet tied to a room are tied to this row's current room and type. */
    private fun hosted(
        dates: List<PricedDate>,
        today: LocalDate,
    ) = dates.map { if (it.date.isBefore(today) && it.roomTypeId == null) it.copy(roomId = roomId, roomTypeId = roomTypeId) else it }

    /** A PENDING row gives its room back; in-house and checked-out rows stay as they are. */
    fun cancelled(now: Instant): BookingRoom {
        requirePending()
        return copy(status = BookingRoomStatus.CANCELLED, updatedAt = now)
    }

    /** A PENDING row whose guest never arrived gives its room back. */
    fun noShow(now: Instant): BookingRoom {
        requirePending()
        return copy(status = BookingRoomStatus.NO_SHOW, noShowAt = now, updatedAt = now)
    }

    /**
     * NO_SHOW → PENDING with the quote of the stay that is left, when its booking is reinstated or, [inHouse] (B79),
     * when this room alone is reinstated inside a CHECKED_IN booking and is expected from [now] on.
     */
    fun reinstated(
        ratePlan: RatePlan,
        baseAmount: Long,
        roomTotal: Long,
        pricedDates: List<PricedDate>,
        now: Instant,
        inHouse: Boolean = false,
    ): BookingRoom {
        if (status != BookingRoomStatus.NO_SHOW) {
            conflict("Booking room is $status", "BOOKING_INVALID_STATE", mapOf("status" to status.name, "bookingRoomId" to id))
        }
        return copy(
            status = BookingRoomStatus.PENDING,
            ratePlan = ratePlan,
            baseAmount = baseAmount,
            roomTotal = roomTotal,
            pricedDates = pricedDates,
            noShowAt = null,
            reinstatedAt = if (inHouse) now else null,
            updatedAt = now,
        )
    }

    companion object {
        fun pending(
            id: String,
            booking: Booking,
            roomTypeId: String,
            roomId: String?,
            ratePlan: RatePlan,
            baseAmount: Long,
            roomTotal: Long,
            pricedDates: List<PricedDate>,
            now: Instant,
        ) = BookingRoom(
            id,
            booking.accommodationId,
            booking.id,
            roomTypeId,
            roomId,
            ratePlan,
            baseAmount,
            roomTotal,
            BookingRoomStatus.PENDING,
            null,
            null,
            null,
            now,
            now,
            pricedDates,
        )
    }
}

/** A real occupant of a booking room; [identityId] is guest's sealed identity, the name lives in guest, never here. */
data class BookingOccupant(
    val id: String,
    val bookingRoomId: String,
    val identityId: String,
    val guestId: String?,
    val ageGroup: AgeGroup,
    val isPrimary: Boolean,
    /** The occupant's identity data was deleted (retention, or the guest's request with no open booking). */
    val erased: Boolean = false,
)

/** `booking_history.action` values of contract 03 §2. */
enum class BookingHistoryAction(
    val value: String,
) {
    CREATED("created"),
    UPDATED("updated"),
    CONFIRMED("confirmed"),
    CANCELLED("cancelled"),
    EXPIRED("expired"),
    NO_SHOW("no_show"),
    ROOM_NO_SHOW("room_no_show"),
    FEES_WAIVED("fees_waived"),
    REINSTATED("reinstated"),
    ROOM_ASSIGNED("room_assigned"),
    ROOM_CHECKED_IN("room_checked_in"),
    ROOM_CHECK_IN_REVERSED("room_check_in_reversed"),
    CHECKOUT_STARTED("checkout_started"),
    CHECKOUT_STEP("checkout_step"),
    CHECKOUT_CANCELLED("checkout_cancelled"),
    ROOM_CHECKOUT_REQUESTED("room_checkout_requested"),
    CHECKED_OUT("checked_out"),
    ROOM_CHECKED_OUT("room_checked_out"),
    ROOM_MOVED("room_moved"),
}

/** [detail] holds business columns only (ids, statuses, instants, amounts), never names or documents. */
data class BookingHistoryEntry(
    val id: String,
    val accommodationId: String,
    val bookingId: String,
    val action: BookingHistoryAction,
    val actor: BookingActorRef?,
    val detail: Map<String, Any?>,
    val createdAt: Instant,
)
