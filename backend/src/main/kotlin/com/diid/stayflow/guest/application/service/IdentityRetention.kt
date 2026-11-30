package com.diid.stayflow.guest.application.service

import com.diid.stayflow.guest.application.port.outbound.GuestBookingReference
import com.diid.stayflow.guest.application.port.outbound.GuestBookingReferences
import com.diid.stayflow.guest.application.port.outbound.GuestRetentionPolicies
import com.diid.stayflow.guest.domain.model.GuestIdentity
import com.diid.stayflow.guest.domain.model.PurgeCandidate
import com.diid.stayflow.guest.domain.port.outbound.GuestIdentityRepository
import java.time.Duration
import java.time.Instant

/**
 * Retention of stay identities and guest profiles, inside the caller's transaction. A row is kept while an open booking
 * (HOLD, CONFIRMED, CHECKED_IN) references it: a stay identity through its booking, a profile as the booker or through
 * a stay identity linked to it. After the last such booking closes, the row is kept for the accommodation's
 * `guest.identity_retention.purgeAfterCheckoutHours`, so the stay report and document re-issue still see it, and for as
 * long as a no-show among those bookings can still be reinstated, whatever queued the row first.
 */
class IdentityRetention(
    private val identities: GuestIdentityRepository,
    private val bookings: GuestBookingReferences,
    private val policies: GuestRetentionPolicies,
) {
    /**
     * Queues what a stay closed at [closedAt] leaves behind: its identities, their linked profiles and [profileIds].
     * A row another open booking still needs is queued for a re-check at that booking's planned check-out instead.
     */
    fun schedule(
        accommodationId: String,
        rows: List<GuestIdentity>,
        profileIds: Collection<String>,
        closedAt: Instant,
        now: Instant,
    ) {
        val candidates =
            rows.map { PurgeCandidate(it.id, accommodationId, it.bookingId) } +
                (profileIds + rows.mapNotNull { it.guestId }).distinct().map { PurgeCandidate(it, accommodationId, profile = true) }
        if (candidates.isEmpty()) return
        val hours = retention(accommodationId)
        val references = references(accommodationId, candidates)
        candidates.forEach { candidate ->
            val found = references.getValue(candidate)
            val open = found.filter { it.open }
            val due =
                if (open.isEmpty()) {
                    (found.mapNotNull { it.retainedUntil(hours) } + closedAt.plus(hours)).max()
                } else {
                    maxOf(closedAt, open.maxOf { it.checkOutAt }).plus(hours)
                }
            identities.schedulePurge(candidate, due, now)
        }
    }

    /**
     * Re-checks rows the purge job locked: returns those whose retention has ended. A row an open booking references
     * moves to that booking's planned check-out; a row whose latest booking closed recently moves to the end of its
     * retention window.
     */
    fun expired(
        candidates: List<PurgeCandidate>,
        now: Instant,
    ): List<PurgeCandidate> =
        candidates.groupBy { it.accommodationId }.flatMap { (accommodationId, group) ->
            // Rows no booking references (unused declarations, stays outside a booking) are purged without the policy.
            val hours by lazy { retention(accommodationId) }
            val references = references(accommodationId, group)
            group.filter { candidate ->
                val found = references.getValue(candidate)
                val open = found.filter { it.open }
                val keepUntil =
                    if (open.isEmpty()) {
                        found
                            .mapNotNull { it.retainedUntil(hours) }
                            .maxOrNull()
                            ?.takeIf { it.isAfter(now) }
                    } else {
                        maxOf(now, open.maxOf { it.checkOutAt }).plus(hours)
                    }
                keepUntil?.let { identities.reschedule(candidate, it, now) }
                keepUntil == null
            }
        }

    /** Whether an open booking (HOLD, CONFIRMED, CHECKED_IN) still references [candidate], so its row cannot be deleted. */
    fun inUse(
        accommodationId: String,
        candidate: PurgeCandidate,
    ): Boolean = references(accommodationId, listOf(candidate)).getValue(candidate).any { it.open }

    private fun retention(accommodationId: String): Duration =
        Duration.ofHours(policies.retention(accommodationId).purgeAfterCheckoutHours.toLong())

    private fun references(
        accommodationId: String,
        candidates: List<PurgeCandidate>,
    ): Map<PurgeCandidate, List<GuestBookingReference>> {
        val profiles = candidates.filter { it.profile }.map { it.id }.distinct()
        val linked = identities.linkedBookingIds(accommodationId, profiles)
        val bookingIds = (candidates.mapNotNull { it.bookingId } + linked.values.flatten()).distinct()
        val found = bookings.find(accommodationId, profiles, bookingIds)
        return candidates.associateWith { candidate ->
            if (candidate.profile) {
                val stays = linked[candidate.id].orEmpty()
                found.filter { it.bookerGuestId == candidate.id || it.bookingId in stays }
            } else {
                found.filter { it.bookingId == candidate.bookingId }
            }
        }
    }
}
