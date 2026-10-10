package com.diid.stayflow.booking.domain.port.outbound

import com.diid.stayflow.booking.domain.model.Reservation
import com.diid.stayflow.booking.domain.model.ReservationActivationCandidate
import com.diid.stayflow.booking.domain.model.ReservationCheckoutCandidate
import com.diid.stayflow.booking.domain.model.StayKind
import java.time.Instant

interface ReservationRepository {
    /** Unfinalized stays past their expiry that end at it ([StayKind.endsAtExpiry]), by expiry then id, after [after]. */
    fun checkoutCandidates(
        now: Instant,
        after: ReservationCheckoutCandidate?,
        limit: Int,
    ): List<ReservationCheckoutCandidate>

    fun pendingCheckoutsForRoom(
        roomId: String,
        now: Instant,
    ): List<Reservation>

    fun hasLaterOccupancy(reservation: Reservation): Boolean

    fun find(
        id: String,
        lock: Boolean = false,
    ): Reservation?

    fun findByCode(
        accommodationId: String,
        code: String,
    ): Reservation?

    fun findSnapshot(id: String): Reservation? = find(id)

    fun findLatestForRooms(
        roomIds: List<String>,
        now: Instant,
    ): List<Reservation>

    fun hasOverlap(
        roomId: String,
        startsAt: Instant?,
        expiresAt: Instant,
        excludingId: String? = null,
    ): Boolean

    /** Stays of the accommodation whose window overlaps `[from, to)` by the [hasOverlap] rule; empty [roomIds] means all rooms. */
    fun overlapping(
        accommodationId: String,
        roomIds: Set<String>,
        from: Instant,
        to: Instant,
    ): List<Reservation>

    fun activationCandidates(
        now: Instant,
        after: ReservationActivationCandidate?,
        limit: Int,
    ): List<ReservationActivationCandidate>

    fun save(reservation: Reservation): Reservation

    fun hasActiveForRoom(
        roomId: String,
        now: Instant,
    ): Boolean
}
