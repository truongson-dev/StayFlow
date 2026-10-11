package com.diid.stayflow.guest.application.service

import com.diid.stayflow.guest.application.port.inbound.DeleteGuestSensitiveUseCase
import com.diid.stayflow.guest.application.port.outbound.GuestUnitOfWork
import com.diid.stayflow.guest.application.query.GuestIdentityQuery
import com.diid.stayflow.guest.domain.exception.guestNotFound
import com.diid.stayflow.guest.domain.model.GuestContact
import com.diid.stayflow.guest.domain.model.GuestErasure
import com.diid.stayflow.guest.domain.model.GuestIdentity
import com.diid.stayflow.guest.domain.model.PurgeCandidate
import com.diid.stayflow.guest.domain.port.outbound.GuestIdentityRepository
import com.diid.stayflow.guest.domain.port.outbound.GuestRepository
import java.time.Clock
import java.time.Instant

/**
 * The guest asks for their personal data to be erased. The request is about the person, not one row: every unpurged
 * identity linked to the same profile (a repeat guest has one per stay) gets the same decision, row by row, depending
 * on whether a booking still needs it:
 * - no open booking: the sensitive data is deleted for real, at once;
 * - an open booking (HOLD, CONFIRMED, CHECKED_IN) still references it: the stay goes on, so the data is overwritten
 *   with placeholders ([GuestErasure]) and marked; the retention purge deletes it for real after the booking closes.
 * An identity without a profile is only itself. The profile is decided once, the same way: a profile another open
 * booking needs is overwritten even when every identity is deleted. Each identity touched leaves its own audit row.
 */
class DeleteGuestSensitiveService(
    private val work: GuestUnitOfWork,
    private val access: GuestAccess,
    private val identities: GuestIdentityRepository,
    private val guests: GuestRepository,
    private val people: GuestPeople,
    private val retention: IdentityRetention,
    private val clock: Clock,
    private val audit: GuestAuditTrail,
    private val boundary: GuestBoundary,
) : DeleteGuestSensitiveUseCase {
    override fun execute(query: GuestIdentityQuery) =
        boundary.execute {
            work.execute {
                access.staff(query.accommodationId, GuestAccess.GUEST_UPDATE)
                access.staff(query.accommodationId, GuestAccess.IDENTITY_READ)
                // Same profile-before-identity lock order as check-in.
                guests.lockProfiles(query.accommodationId)
                val requested = identities.find(query.accommodationId, query.identityId, lock = true) ?: guestNotFound()
                val now = clock.instant()
                val samePerson =
                    requested.guestId?.let { identities.findByGuest(query.accommodationId, it, lock = true) }.orEmpty()
                (listOf(requested) + samePerson).distinctBy { it.id }.forEach { erase(query.accommodationId, it, now) }
                if (requested.guestId != null) erasePersonProfile(query.accommodationId, requested.guestId, now)
            }
        }

    private fun erase(
        accommodationId: String,
        identity: GuestIdentity,
        now: Instant,
    ) {
        val ownRow = PurgeCandidate(identity.id, accommodationId, identity.bookingId)
        val inUse = retention.inUse(accommodationId, ownRow)
        val outcome =
            when {
                identity.purged || (identity.anonymised && inUse) -> {
                    return
                }

                inUse -> {
                    identities.update(people.anonymise(identity, now))
                    ANONYMISED
                }

                else -> {
                    identities.purgeScheduled(ownRow, now)
                    PURGED
                }
            }
        audit.record(
            accommodationId,
            "identity_deleted",
            "guest_identity",
            identity.id,
            now,
            details = mapOf("outcome" to outcome),
        )
    }

    private fun erasePersonProfile(
        accommodationId: String,
        guestId: String,
        now: Instant,
    ) {
        val profile = PurgeCandidate(guestId, accommodationId, profile = true)
        if (retention.inUse(accommodationId, profile)) {
            val guest = guests.find(accommodationId, guestId) ?: return
            if (guest.erased || guest.anonymised) return
            val overwritten = guest.profile.run { GuestErasure.overwrite(GuestContact(fullName, phone, email, note)) }
            val placeholders =
                guest.profile.copy(
                    fullName = overwritten.fullName,
                    phone = overwritten.phone,
                    email = overwritten.email,
                    note = overwritten.note,
                )
            guests.anonymise(guest.copy(profile = placeholders), now)
        } else {
            identities.purgeScheduled(profile, now)
        }
    }

    private companion object {
        const val ANONYMISED = "anonymised"
        const val PURGED = "purged"
    }
}
