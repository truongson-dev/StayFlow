package com.diid.stayflow.booking.domain.model

import java.time.Duration
import java.time.Instant
import java.time.temporal.ChronoUnit
import com.diid.stayflow.booking.domain.exception.reservationConflict as conflict
import com.diid.stayflow.booking.domain.exception.reservationInvalid as invalid

/** A stay identifies an immutable room and the end of its access window. */
class Reservation private constructor(
    val id: String,
    val roomId: String,
    val expiresAt: Instant,
    val startsAt: Instant?,
    val occupancyAppliedAt: Instant?,
    val code: String,
    val accommodationId: String,
    /** What this stay is, fixed at creation; its lifecycle rules read it ([StayKind]). */
    val kind: StayKind,
    val checkoutFinalizedAt: Instant? = null,
) {
    init {
        if (id.isBlank() || roomId.isBlank()) invalid("Reservation and room identifiers must not be blank")
    }

    init {
        ReservationCode.requireValid(code)
        if (accommodationId.isBlank()) invalid("Accommodation identifier must not be blank")
    }

    fun needsOccupancy(now: Instant) =
        checkoutFinalizedAt == null && occupancyAppliedAt == null && startsAt != null && !startsAt.isAfter(now) && expiresAt.isAfter(now)

    fun applyOccupancy(now: Instant): Reservation {
        if (!needsOccupancy(now)) conflict("Reservation is not due for occupancy")
        return Reservation(id, roomId, expiresAt, startsAt, now, code, accommodationId, kind, checkoutFinalizedAt)
    }

    fun isActive(now: Instant) = expiresAt.isAfter(now)

    /**
     * The stay's room status where this stay alone decides it: a stay without a booking is checked out exactly when
     * its checkout is finalized. Null for a [StayKind.BOOKING] stay, whose booking keeps its room's status.
     */
    val status: BookingRoomStatus?
        get() =
            when {
                kind.bookingOwned -> null
                checkoutFinalizedAt == null -> BookingRoomStatus.IN_HOUSE
                else -> BookingRoomStatus.CHECKED_OUT
            }

    fun updateExpiry(
        requested: Instant,
        now: Instant,
    ): Reservation {
        if (!isActive(now)) conflict("An expired reservation cannot be reopened", "RESERVATION_EXPIRED")
        val expiry = futureExpiry(requested, now)
        if (startsAt != null && !expiry.isAfter(startsAt)) {
            invalid("Check-out must be after check-in", "RESERVATION_CHECKOUT_BEFORE_CHECKIN")
        }
        return copy(expiresAt = expiry)
    }

    /**
     * Booking extension (decision B4): a booking stay stays open past its expiry until the booking checks out, so an
     * overdue one reopens to the new check-out; a finalized stay never reopens.
     */
    fun extendBookingStay(
        requested: Instant,
        now: Instant,
    ): Reservation {
        if (checkoutFinalizedAt != null) conflict("A checked-out stay cannot be reopened", "RESERVATION_EXPIRED")
        val expiry = futureExpiry(requested, now)
        if (startsAt != null && !expiry.isAfter(startsAt)) {
            invalid("Check-out must be after check-in", "RESERVATION_CHECKOUT_BEFORE_CHECKIN")
        }
        return copy(expiresAt = expiry)
    }

    /**
     * Room move (B39): the open stay continues in [roomId] from [now] on, keeping its id, code, guest access and
     * expiry; the new room's occupancy is applied again.
     */
    fun moveTo(
        roomId: String,
        now: Instant,
    ): Reservation {
        if (checkoutFinalizedAt != null || !isActive(now)) conflict("Only an open stay moves to another room", "RESERVATION_EXPIRED")
        if (roomId == this.roomId) invalid("The stay is already in that room")
        return Reservation(id, roomId, expiresAt, now, null, code, accommodationId, kind, null)
    }

    fun finalizeCheckout(now: Instant): Reservation =
        if (checkoutFinalizedAt != null) {
            this
        } else {
            Reservation(id, roomId, minOf(expiresAt, now), startsAt, occupancyAppliedAt, code, accommodationId, kind, now)
        }

    fun close(now: Instant): Reservation = if (!expiresAt.isAfter(now)) this else copy(expiresAt = minOf(expiresAt, now))

    /** Past its planned check-out and not checked out: only a booking stay still in house is open now (decision B4). */
    fun overdue(now: Instant) = checkoutFinalizedAt == null && !isActive(now)

    /**
     * The end of the guest's access window as of [now] (REQ-05, CO-05). A booking stay still in house past its planned
     * check-out ([inHouse], read by the caller only when [overdue]) stays open until the booking checks the room out, and
     * so does its guest's access, like Mews and OPERA keep a late guest's portal open until departure: it is granted
     * [OVERSTAY_LEASE] from [now], read again on every request, so the actual checkout, a reversal or a no-show ends it
     * at once. Any other stay's window ends at [expiresAt].
     */
    fun guestAccessEnd(
        now: Instant,
        inHouse: Boolean,
    ): Instant = if (inHouse && overdue(now)) now.plus(OVERSTAY_LEASE) else expiresAt

    fun guestAccessExpiry(
        now: Instant,
        inHouse: Boolean = false,
    ): Instant {
        val expiry = guestAccessEnd(now, inHouse).truncatedTo(ChronoUnit.SECONDS)
        if (!expiry.isAfter(now)) conflict("Reservation has no remaining guest access window", "RESERVATION_EXPIRED")
        return expiry
    }

    private fun copy(expiresAt: Instant = this.expiresAt) =
        Reservation(id, roomId, expiresAt, startsAt, occupancyAppliedAt, code, accommodationId, kind, checkoutFinalizedAt)

    private fun state() = listOf(id, roomId, expiresAt, startsAt, occupancyAppliedAt, code, accommodationId, kind, checkoutFinalizedAt)

    override fun equals(other: Any?) = this === other || (other is Reservation && state() == other.state())

    override fun hashCode() = state().hashCode()

    companion object {
        /** How long a guest still in house past the planned check-out is granted at a time (REQ-05); renewed per read. */
        val OVERSTAY_LEASE: Duration = Duration.ofMinutes(15)

        internal fun rehydrate(
            id: String,
            roomId: String,
            expiresAt: Instant,
            startsAt: Instant? = null,
            occupancyAppliedAt: Instant? = null,
            code: String,
            accommodationId: String,
            kind: StayKind,
            checkoutFinalizedAt: Instant? = null,
        ) = Reservation(id, roomId, expiresAt, startsAt, occupancyAppliedAt, code, accommodationId, kind, checkoutFinalizedAt)

        fun register(
            id: String,
            roomId: String,
            expiresAt: Instant,
            now: Instant,
            startsAt: Instant? = null,
            code: String,
            accommodationId: String,
            kind: StayKind,
        ): Reservation {
            val start =
                startsAt?.let { requested ->
                    if (!requested.isAfter(now)) {
                        requested
                    } else {
                        requested.truncatedTo(ChronoUnit.SECONDS).let { if (it == requested) it else it.plusSeconds(1) }
                    }
                } ?: now
            val expiry = futureExpiry(expiresAt, now)
            if (!expiry.isAfter(start)) invalid("Check-out must be after check-in", "RESERVATION_CHECKOUT_BEFORE_CHECKIN")
            return Reservation(id, roomId, expiry, start, null, code, accommodationId, kind)
        }

        private fun futureExpiry(
            requested: Instant,
            now: Instant,
        ): Instant {
            val expiry = requested.truncatedTo(ChronoUnit.SECONDS)
            if (!expiry.isAfter(now)) {
                invalid("Reservation expiry must be in the future at whole-second precision", "RESERVATION_EXPIRY_NOT_FUTURE")
            }
            return expiry
        }
    }
}
