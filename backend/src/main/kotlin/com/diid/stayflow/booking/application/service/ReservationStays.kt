package com.diid.stayflow.booking.application.service

import com.diid.stayflow.booking.application.port.outbound.ReservationBookings
import com.diid.stayflow.booking.application.port.outbound.ReservationCodeGenerator
import com.diid.stayflow.booking.application.port.outbound.ReservationStayTasks
import com.diid.stayflow.booking.application.result.RegisteredReservationResult
import com.diid.stayflow.booking.application.service.mapper.toResult
import com.diid.stayflow.booking.domain.exception.ReservationFailure
import com.diid.stayflow.booking.domain.exception.ReservationFailureKind
import com.diid.stayflow.booking.domain.model.Reservation
import com.diid.stayflow.booking.domain.model.StayKind
import com.diid.stayflow.booking.domain.port.outbound.ReservationRepository
import com.diid.stayflow.booking.domain.service.ReservationPolicy
import java.time.Instant
import java.util.UUID

/** Stay rules shared by the staff and booking ports; callers own authorization, activity and the unit of work. */
class ReservationStays(
    private val repository: ReservationRepository,
    private val scopes: ReservationScopeReader,
    private val locked: LockedReservationReader,
    private val credentials: GuestCredentialIssuer,
    private val policy: ReservationPolicy,
    private val occupancy: ReservationOccupancy,
    private val checkout: ReservationCheckout,
    private val codes: ReservationCodeGenerator,
    private val bookings: ReservationBookings,
    private val tasks: ReservationStayTasks,
) {
    /** Guest QR writes take booking's room lock before any row lock (B3); a booking caller already holds it. */
    fun lockBookingRoom(
        accommodationId: String,
        roomId: String,
    ) = bookings.lockRoom(accommodationId, roomId)

    /** [lockBookingRoom] for the room of an existing stay; an unknown or foreign stay fails later, under its locks. */
    fun lockBookingRoomOf(
        accommodationId: String,
        reservationId: String,
    ) {
        repository.findSnapshot(reservationId)?.takeIf { it.accommodationId == accommodationId }?.let {
            bookings.lockRoom(accommodationId, it.roomId)
        }
    }

    fun register(
        accommodationId: String,
        roomId: String,
        startsAt: Instant?,
        expiresAt: Instant,
        now: Instant,
        kind: StayKind,
        reservationId: String? = null,
    ): RegisteredReservationResult {
        // A money-free stay (Guest QR or an external PMS hotel's arrival) holds a room without a booking or a folio, so
        // it is a manual stay (K3) that must not overlap a booking's hold; a priced stay's caller checked availability.
        val manual = !kind.priced
        scopes.require(accommodationId, roomId, lock = true, available = true, manualStay = manual)
        val proposed =
            Reservation.register(
                reservationId ?: UUID.randomUUID().toString(),
                roomId,
                expiresAt,
                now,
                startsAt,
                code(accommodationId),
                accommodationId,
                kind,
            )
        policy.requireNonOverlapping(repository.hasOverlap(roomId, proposed.startsAt, proposed.expiresAt, proposed.id))
        if (manual) requireNoBookingHold(proposed, now)
        val reservation = occupancy.apply(accommodationId, repository.save(proposed), now)
        return RegisteredReservationResult(reservation.toResult(), credentials.issue(reservation, accommodationId, now))
    }

    fun extend(
        accommodationId: String,
        reservationId: String,
        expiresAt: Instant,
        now: Instant,
    ): Reservation {
        val current = locked.read(accommodationId, reservationId, available = true)
        policy.requireStaffManaged(current.kind)
        val changed = current.updateExpiry(expiresAt, now)
        policy.requireNonOverlapping(repository.hasOverlap(changed.roomId, changed.startsAt, changed.expiresAt, changed.id))
        requireNoBookingHold(changed, now)
        return repository.save(changed)
    }

    /** The booking's extension of its own stay, overdue ones included (B4); booking checked its rooms under its locks. */
    fun extendBookingStay(
        accommodationId: String,
        reservationId: String,
        expiresAt: Instant,
        now: Instant,
    ): Reservation {
        val changed = locked.read(accommodationId, reservationId, available = true).extendBookingStay(expiresAt, now)
        policy.requireNonOverlapping(repository.hasOverlap(changed.roomId, changed.startsAt, changed.expiresAt, changed.id))
        return repository.save(changed)
    }

    /**
     * A Guest QR stay never overlaps a booking's hold on its room (B3), in any PMS mode: without bookings nothing
     * holds. A booking's own stay is extended through the booking, never here.
     */
    private fun requireNoBookingHold(
        stay: Reservation,
        now: Instant,
    ) {
        val from = maxOf(stay.startsAt ?: now, now)
        policy.requireNoBookingHold(bookings.holdsRoom(stay.accommodationId, stay.roomId, from, stay.expiresAt, stay.id))
    }

    /**
     * Room move of a booking's own stay (B39); booking already locked both rooms and checked that the new one is free
     * and READY. The old room is vacated (DIRTY, one cleaning task) and the stay occupies the new one.
     */
    fun moveBookingStay(
        accommodationId: String,
        reservationId: String,
        roomId: String,
        now: Instant,
    ): Reservation {
        // Both room rows before the stay row (lock order room → reservation), in one order for every mover.
        val from = repository.findSnapshot(reservationId)?.takeIf { it.accommodationId == accommodationId }?.roomId
        listOfNotNull(from, roomId).distinct().sorted().forEach { scopes.require(accommodationId, it, lock = true, available = true) }
        val current = locked.read(accommodationId, reservationId, available = true)
        val moved = current.moveTo(roomId, now)
        policy.requireNonOverlapping(repository.hasOverlap(moved.roomId, moved.startsAt, moved.expiresAt, moved.id))
        checkout.moveOut(current, now)
        // The guest's open requests and orders go with them; the vacated room keeps only its new cleaning task.
        tasks.move(accommodationId, reservationId, current.roomId, roomId)
        return occupancy.apply(accommodationId, repository.save(moved), now)
    }

    fun close(
        accommodationId: String,
        reservationId: String,
        now: Instant,
    ): Reservation = checkout.finish(locked.read(accommodationId, reservationId, available = false), now)

    /**
     * The staff close of a Guest QR stay. Any other stay is refused: a booking's or walk-in's stay ends through its
     * checkout, and an external PMS hotel's arrival through the desk checkout or the PMS, which also end its checkout
     * attempt and process case (T11).
     */
    fun closeStaffStay(
        accommodationId: String,
        reservationId: String,
        now: Instant,
    ): Reservation {
        val current = locked.read(accommodationId, reservationId, available = false)
        policy.requireStaffManaged(current.kind)
        return checkout.finish(current, now)
    }

    /**
     * Every registration holds the accommodation row lock taken by [register] until commit, so a code that is free
     * here stays free: no unique violation can abort a caller's transaction and no retry needs a new transaction.
     */
    private fun code(accommodationId: String): String {
        repeat(CODE_ATTEMPTS) {
            val code = codes.generate()
            if (repository.findByCode(accommodationId, code) == null) return code
        }
        throw ReservationFailure(
            "RESERVATION_CODE_UNAVAILABLE",
            ReservationFailureKind.UNAVAILABLE,
            "Could not allocate a reservation code after 10 retries",
        )
    }

    private companion object {
        const val CODE_ATTEMPTS = 11
    }
}
