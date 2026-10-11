package com.diid.stayflow.guest.application.service

import com.diid.stayflow.guest.application.command.CorrectGuestIdentityCommand
import com.diid.stayflow.guest.application.command.PatchValue
import com.diid.stayflow.guest.application.command.UpdateGuestCommand
import com.diid.stayflow.guest.application.port.inbound.CorrectGuestIdentityUseCase
import com.diid.stayflow.guest.application.port.inbound.UpdateGuestUseCase
import com.diid.stayflow.guest.application.port.outbound.GuestUnitOfWork
import com.diid.stayflow.guest.application.result.IdentityResult
import com.diid.stayflow.guest.domain.exception.guestConflict
import com.diid.stayflow.guest.domain.exception.guestNotFound
import com.diid.stayflow.guest.domain.exception.invalidGuestInput
import com.diid.stayflow.guest.domain.port.outbound.GuestIdentityRepository
import com.diid.stayflow.guest.domain.port.outbound.GuestRepository
import com.diid.stayflow.guest.domain.service.PersonRules
import java.time.Clock

/** Assigned-person correction has no check-in group transition, PMS write or DiFlow event. */
class CorrectGuestIdentityService(
    private val work: GuestUnitOfWork,
    private val access: GuestAccess,
    private val identities: GuestIdentityRepository,
    private val guests: GuestRepository,
    private val people: GuestPeople,
    private val rules: PersonRules,
    private val updateGuest: UpdateGuestUseCase,
    private val views: GuestViews,
    private val clock: Clock,
    private val audit: GuestAuditTrail,
    private val boundary: GuestBoundary,
) : CorrectGuestIdentityUseCase {
    override fun execute(command: CorrectGuestIdentityCommand): IdentityResult =
        boundary.execute {
            work.execute {
                val accommodation = access.staff(command.accommodationId, GuestAccess.GUEST_UPDATE)
                val reason =
                    command.reason?.trim()?.takeIf { it.isNotEmpty() }
                        ?: invalidGuestInput("reason", "A correction reason is required")
                if (reason.length > 200 || '\u0000' in reason) {
                    invalidGuestInput("reason", "The correction reason must have at most 200 characters and no null character")
                }
                // Same profile-before-identity lock order as check-in. It also serializes document corrections
                // against registration, so two desks cannot assign the same document within one booking.
                guests.lockProfiles(accommodation.id)
                val identity = identities.find(accommodation.id, command.identityId, lock = true) ?: guestNotFound()
                if (identity.purged) GuestPeople.purged()
                if (identity.reservationId == null) {
                    guestConflict("GUEST_CONFLICT", "This person has not been assigned to a stay")
                }
                val previous = people.person(identity)
                val incoming =
                    command.person.draft().copy(
                        email = previous.data.email,
                        relation = previous.data.relation,
                        stayPurpose = previous.data.stayPurpose,
                        stayPurposeDetail = previous.data.stayPurposeDetail,
                    )
                val person =
                    rules.validate(
                        incoming,
                        identity.role,
                        clock.today(accommodation),
                        "person",
                        requirePurposeDetail = previous.data.stayPurposeDetail != null,
                    )
                val now = clock.instant()
                val corrected = people.reseal(identity, person, now)
                val peers =
                    identity.bookingId?.let { identities.findByBooking(accommodation.id, it) }
                        ?: identities.findByReservation(accommodation.id, requireNotNull(identity.reservationId))
                if (corrected.identityHash != null &&
                    peers.any {
                        it.id != identity.id && !it.purged && it.identityHash == corrected.identityHash
                    }
                ) {
                    guestConflict("GUEST_CONFLICT", "Another person in this booking already uses this document")
                }
                if (previous.data.fullName != person.data.fullName) {
                    identity.guestId?.let {
                        updateGuest.execute(UpdateGuestCommand(accommodation.id, it, fullName = PatchValue.Replace(person.data.fullName)))
                    }
                }
                identities.update(corrected)
                val changed =
                    listOfNotNull(
                        "fullName".takeIf { previous.data.fullName != person.data.fullName },
                        "dateOfBirth".takeIf { previous.data.dateOfBirth != person.data.dateOfBirth },
                        "gender".takeIf { previous.gender != person.gender },
                        "nationality".takeIf { previous.nationality != person.nationality },
                        "documentType".takeIf { previous.data.documentType != person.data.documentType },
                        "documentNumber".takeIf { previous.data.documentNumber != person.data.documentNumber },
                        "phone".takeIf { previous.data.phone != person.data.phone },
                        "address".takeIf { previous.data.address != person.data.address },
                    )
                audit.record(
                    accommodation.id,
                    "identity_corrected",
                    "guest_identity",
                    identity.id,
                    now,
                    details = mapOf("changedFields" to changed),
                    reason = reason,
                    links =
                        listOfNotNull(
                            identity.bookingId?.let { "booking" to it },
                            identity.reservationId?.let { "reservation" to it },
                            identity.guestId?.let { "guest" to it },
                        ),
                )
                views.identity(corrected)
            }
        }
}
