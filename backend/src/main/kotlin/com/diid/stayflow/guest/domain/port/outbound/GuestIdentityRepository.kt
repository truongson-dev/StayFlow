package com.diid.stayflow.guest.domain.port.outbound

import com.diid.stayflow.guest.domain.model.GuestIdentity
import com.diid.stayflow.guest.domain.model.PurgeCandidate
import java.time.Instant

interface GuestIdentityRepository {
    fun find(
        accommodationId: String,
        id: String,
        lock: Boolean = false,
    ): GuestIdentity?

    fun findByGroups(
        accommodationId: String,
        groupIds: Collection<String>,
    ): List<GuestIdentity>

    fun findByBooking(
        accommodationId: String,
        bookingId: String,
    ): List<GuestIdentity>

    fun findByBookings(
        accommodationId: String,
        bookingIds: Collection<String>,
    ): List<GuestIdentity>

    /** Every unpurged stay identity linked to the profile [guestId], in id order; with [lock] each row is locked. */
    fun findByGuest(
        accommodationId: String,
        guestId: String,
        lock: Boolean = false,
    ): List<GuestIdentity>

    fun bookingIdsForGuest(
        accommodationId: String,
        guestId: String,
    ): List<String>

    fun findByReservation(
        accommodationId: String,
        reservationId: String,
    ): List<GuestIdentity>

    fun findByReservations(
        accommodationId: String,
        reservationIds: Collection<String>,
    ): List<GuestIdentity> = reservationIds.distinct().flatMap { findByReservation(accommodationId, it) }

    /** The profile most recently linked to an unpurged identity with this hash. */
    fun recognizedGuestId(
        accommodationId: String,
        identityHash: String,
    ): String?

    fun insert(identity: GuestIdentity)

    fun update(identity: GuestIdentity)

    /** The bookings each of [guestIds] is linked to through a stay identity. */
    fun linkedBookingIds(
        accommodationId: String,
        guestIds: Collection<String>,
    ): Map<String, Set<String>>

    /** Locks up to [limit] due rows, skipping rows another purge worker holds. */
    fun lockDue(
        now: Instant,
        limit: Int,
    ): List<PurgeCandidate>

    /** Enqueues only this row, due at [dueAt], without deleting data; never postpones an earlier due time. */
    fun schedulePurge(
        candidate: PurgeCandidate,
        dueAt: Instant,
        now: Instant,
    )

    /** Moves a row the purge worker locked to [dueAt], for data an open or recent booking still needs. */
    fun reschedule(
        candidate: PurgeCandidate,
        dueAt: Instant,
        now: Instant,
    )

    /** Deletes only the queued row already locked by the worker, within the batch transaction. */
    fun purgeScheduled(
        candidate: PurgeCandidate,
        now: Instant,
    )

    fun purge(
        candidate: PurgeCandidate,
        now: Instant,
    )

    fun countOverdue(now: Instant): Long
}
