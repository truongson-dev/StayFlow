package com.diid.stayflow.guest.application.service

import com.diid.stayflow.guest.application.command.UpdateDeclaredPersonCommand
import com.diid.stayflow.guest.application.port.inbound.UpdateDeclaredPersonUseCase
import com.diid.stayflow.guest.application.port.outbound.GuestUnitOfWork
import com.diid.stayflow.guest.application.result.IdentityResult
import com.diid.stayflow.guest.domain.exception.guestConflict
import com.diid.stayflow.guest.domain.exception.guestNotFound
import com.diid.stayflow.guest.domain.port.outbound.CheckinGroupRepository
import com.diid.stayflow.guest.domain.port.outbound.GuestIdentityRepository
import com.diid.stayflow.guest.domain.service.CheckinGroupRules
import com.diid.stayflow.guest.domain.service.PersonRules
import java.time.Clock

/**
 * Reception corrects an unassigned declaration; the identity and group links stay stable. The group keeps when it was
 * first corrected (`corrected_at`, BPMN-04).
 */
class UpdateDeclaredPersonService(
    private val work: GuestUnitOfWork,
    private val access: GuestAccess,
    private val identities: GuestIdentityRepository,
    private val groups: CheckinGroupRepository,
    private val people: GuestPeople,
    private val rules: PersonRules,
    private val groupRules: CheckinGroupRules,
    private val views: GuestViews,
    private val clock: Clock,
    private val audit: GuestAuditTrail,
    private val boundary: GuestBoundary,
) : UpdateDeclaredPersonUseCase {
    override fun execute(command: UpdateDeclaredPersonCommand): IdentityResult =
        boundary.execute {
            work.execute {
                val accommodation = access.staff(command.accommodationId, "booking.stay.check_in")
                access.staff(command.accommodationId, GuestAccess.CHECKIN_GROUP_READ)
                val snapshot = identities.find(accommodation.id, command.identityId) ?: guestNotFound()
                val groupId = snapshot.checkinGroupId ?: guestNotFound()
                // Same group-before-person lock order as reception check-in and expiry.
                val group = groups.find(accommodation.id, groupId, lock = true) ?: guestNotFound()
                val identity = identities.find(accommodation.id, command.identityId, lock = true) ?: guestNotFound()
                if (identity.purged) GuestPeople.purged()
                if (identity.bookingId != null || identity.reservationId != null) {
                    guestConflict("GUEST_CONFLICT", "This person has already been assigned to a stay")
                }
                val now = clock.instant()
                groupRules.requireOpen(group, now)
                val previous = people.person(identity).data
                val incoming = command.person.draft()
                val purpose = incoming.stayPurpose ?: previous.stayPurpose
                val detail = incoming.stayPurposeDetail ?: previous.stayPurposeDetail.takeIf { purpose == previous.stayPurpose }
                val person =
                    rules.validate(
                        incoming.copy(stayPurpose = purpose, stayPurposeDetail = detail),
                        identity.role,
                        clock.today(accommodation),
                        "person",
                        requirePurposeDetail =
                            (incoming.stayPurpose != null && incoming.stayPurpose != previous.stayPurpose) ||
                                incoming.stayPurposeDetail != null || previous.stayPurposeDetail != null,
                    )
                val corrected = people.reseal(identity, person, now)
                if (corrected.identityHash != null &&
                    identities.findByGroups(accommodation.id, listOf(groupId)).any {
                        it.id != identity.id && !it.purged && it.identityHash == corrected.identityHash
                    }
                ) {
                    guestConflict("GUEST_CONFLICT", "Another person in this group already uses this document")
                }
                identities.update(corrected)
                // BPMN-04: the first correction is when the check-in case leaves matching for editing.
                groups.markCorrected(accommodation.id, group.id, now)
                audit.record(
                    accommodation.id,
                    "declaration_updated",
                    "guest_identity",
                    corrected.id,
                    now,
                    links = listOf("checkin_group" to group.id),
                )
                views.identity(corrected)
            }
        }
}
