package com.diid.stayflow.guest.application.service

import com.diid.stayflow.guest.application.port.outbound.PersonalDataProtection
import com.diid.stayflow.guest.application.result.CheckinGroupResult
import com.diid.stayflow.guest.application.result.GuestResult
import com.diid.stayflow.guest.application.result.GuestSummaryResult
import com.diid.stayflow.guest.application.result.IdentityResult
import com.diid.stayflow.guest.application.result.PersonResult
import com.diid.stayflow.guest.domain.model.CheckinGroup
import com.diid.stayflow.guest.domain.model.Guest
import com.diid.stayflow.guest.domain.model.GuestIdentity
import com.diid.stayflow.guest.domain.model.IdentityRole

/** Maps domain state to public results, decrypting personal data only for unpurged identities. */
class GuestViews(
    private val protection: PersonalDataProtection,
) {
    fun guest(guest: Guest): GuestResult =
        with(guest.profile) {
            GuestResult(
                guest.id,
                guest.code,
                fullName,
                phone,
                email,
                nationality,
                source.name,
                tags,
                note,
                guest.isActive,
                guest.createdAt,
                guest.updatedAt,
                guest.erased,
                guest.anonymised,
            )
        }

    /**
     * What other contexts show or contact. An overwritten profile keeps its placeholder name but no phone or email: a
     * placeholder is no address, so no mail or message may be sent to it.
     */
    fun summary(guest: Guest): GuestSummaryResult =
        with(guest.profile) {
            GuestSummaryResult(
                guest.id,
                guest.code,
                fullName,
                phone.takeUnless { guest.anonymised },
                email.takeUnless { guest.anonymised },
                nationality,
                tags,
                guest.isActive,
                guest.erased,
            )
        }

    fun identity(identity: GuestIdentity): IdentityResult {
        val person =
            identity.sealed?.let { sealed ->
                protection.open(identity.accommodationId, identity.id, sealed).let {
                    PersonResult(
                        it.fullName,
                        it.dateOfBirth,
                        it.documentType,
                        it.documentNumber,
                        it.phone,
                        it.email,
                        it.address,
                        it.relation,
                        it.stayPurpose,
                        it.stayPurposeDetail,
                    )
                }
            }
        return IdentityResult(
            identity.id,
            identity.guestId,
            identity.checkinGroupId,
            identity.bookingId,
            identity.role.name,
            identity.ageGroup.name,
            identity.gender?.wire,
            identity.birthYear,
            identity.nationality,
            identity.purged,
            identity.purgeAfter,
            person,
            identity.reservationId,
            identity.anonymised,
        )
    }

    /** The representative first, then members in declaration order. */
    fun group(
        group: CheckinGroup,
        identities: List<GuestIdentity>,
    ): CheckinGroupResult =
        CheckinGroupResult(
            group.id,
            group.code,
            group.checkInDate,
            group.checkOutDate,
            group.purpose.wire,
            group.roomPreference?.wire,
            group.otaSource?.wire,
            group.status.name,
            group.expiresAt,
            identities
                .filter { it.checkinGroupId == group.id }
                .sortedWith(compareBy({ it.role != IdentityRole.REPRESENTATIVE }, { it.createdAt }, { it.id }))
                .map(::identity),
            group.preferredRoomTypeId,
            group.preferredRoomTypeName,
            group.createdAt,
            group.deskOpenedAt,
            group.correctedAt,
            group.paymentMode?.name,
        )
}
