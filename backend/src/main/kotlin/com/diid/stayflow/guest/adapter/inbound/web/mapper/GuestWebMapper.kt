package com.diid.stayflow.guest.adapter.inbound.web.mapper

import com.diid.stayflow.guest.adapter.inbound.web.response.CheckinGroupResponse
import com.diid.stayflow.guest.adapter.inbound.web.response.CheckinLinkResponse
import com.diid.stayflow.guest.adapter.inbound.web.response.CreatedCheckinGroupResponse
import com.diid.stayflow.guest.adapter.inbound.web.response.GuestListItemResponse
import com.diid.stayflow.guest.adapter.inbound.web.response.GuestPageResponse
import com.diid.stayflow.guest.adapter.inbound.web.response.GuestResponse
import com.diid.stayflow.guest.adapter.inbound.web.response.IdentityResponse
import com.diid.stayflow.guest.adapter.inbound.web.response.PersonResponse
import com.diid.stayflow.guest.adapter.inbound.web.response.PublicCheckinGroupResponse
import com.diid.stayflow.guest.adapter.inbound.web.response.PublicIdentityResponse
import com.diid.stayflow.guest.adapter.inbound.web.response.ReceptionCheckinGroupResponse
import com.diid.stayflow.guest.application.result.CheckinGroupResult
import com.diid.stayflow.guest.application.result.CheckinLinkResult
import com.diid.stayflow.guest.application.result.CreatedCheckinGroupResult
import com.diid.stayflow.guest.application.result.GuestPageResult
import com.diid.stayflow.guest.application.result.GuestResult
import com.diid.stayflow.guest.application.result.IdentityResult
import com.diid.stayflow.guest.application.result.PersonResult
import com.diid.stayflow.guest.application.result.ReceptionCheckinGroupResult
import java.util.Base64

class GuestWebMapper {
    fun guest(result: GuestResult) =
        with(result) {
            GuestResponse(
                id,
                code,
                fullName,
                phone,
                email,
                nationality,
                source,
                tags,
                note,
                isActive,
                createdAt,
                updatedAt,
                erased,
                anonymised,
            )
        }

    fun page(result: GuestPageResult) =
        GuestPageResponse(
            result.items.map {
                GuestListItemResponse(
                    it.id,
                    it.code,
                    it.fullName,
                    it.phone,
                    it.email,
                    it.nationality,
                    it.source,
                    it.tags,
                    it.isActive,
                    it.erased,
                    it.anonymised,
                )
            },
            result.page,
            result.size,
            result.hasNext,
        )

    fun identity(result: IdentityResult) =
        with(result) {
            IdentityResponse(
                id,
                guestId,
                checkinGroupId,
                bookingId,
                role,
                ageGroup,
                gender,
                birthYear,
                nationality,
                purged,
                purgeAfter,
                person?.let(::person),
                reservationId,
                anonymised,
            )
        }

    /** The guest's own group view, without internal booking or guest ids (G5). */
    fun publicGroup(result: CheckinGroupResult) =
        with(result) {
            PublicCheckinGroupResponse(
                id,
                code,
                checkInDate,
                checkOutDate,
                purpose,
                roomPreference,
                otaSource,
                status,
                expiresAt,
                people.map {
                    PublicIdentityResponse(
                        it.id,
                        it.checkinGroupId,
                        it.role,
                        it.ageGroup,
                        it.gender,
                        it.birthYear,
                        it.nationality,
                        // The guest's own view reads an overwritten identity as deleted: nothing of theirs is left to show.
                        it.purged || it.anonymised,
                        it.purgeAfter,
                        it.person?.takeUnless { _ -> it.anonymised }?.let(::person),
                    )
                },
                preferredRoomTypeId,
                preferredRoomTypeName,
            )
        }

    private fun person(result: PersonResult) =
        with(result) {
            PersonResponse(
                fullName,
                dateOfBirth,
                documentType,
                documentNumber,
                phone,
                email,
                address,
                relation,
                stayPurpose,
                stayPurposeDetail,
            )
        }

    fun group(result: CheckinGroupResult) =
        with(result) {
            CheckinGroupResponse(
                id,
                code,
                checkInDate,
                checkOutDate,
                purpose,
                roomPreference ?: preferredRoomTypeName.orEmpty(),
                otaSource,
                status,
                expiresAt,
                people.map(::identity),
                preferredRoomTypeId,
                preferredRoomTypeName,
                paymentMode,
            )
        }

    fun reception(result: ReceptionCheckinGroupResult) = ReceptionCheckinGroupResponse(group(result.group))

    fun created(result: CreatedCheckinGroupResult) = CreatedCheckinGroupResponse(result.groupId, result.code, result.groupToken)

    fun checkinLink(result: CheckinLinkResult) = CheckinLinkResponse(result.url)
}
