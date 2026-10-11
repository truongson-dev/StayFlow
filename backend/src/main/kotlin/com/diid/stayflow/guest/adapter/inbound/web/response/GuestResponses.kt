package com.diid.stayflow.guest.adapter.inbound.web.response

import com.fasterxml.jackson.annotation.JsonInclude
import java.time.Instant
import java.time.LocalDate

data class GuestResponse(
    val id: String,
    val code: String,
    val fullName: String,
    val phone: String?,
    val email: String?,
    val nationality: String?,
    val source: String,
    val tags: List<String>,
    val note: String?,
    val isActive: Boolean,
    val createdAt: Instant,
    val updatedAt: Instant,
    /** The personal data was deleted ([fullName] is then empty). */
    val erased: Boolean,
    /** The contact was overwritten with placeholders at the guest's request while a booking was open. */
    val anonymised: Boolean,
)

data class GuestListItemResponse(
    val id: String,
    val code: String,
    val fullName: String,
    val phone: String?,
    val email: String?,
    val nationality: String?,
    val source: String,
    val tags: List<String>,
    val isActive: Boolean,
    val erased: Boolean,
    val anonymised: Boolean,
)

data class GuestPageResponse(
    val items: List<GuestListItemResponse>,
    val page: Int,
    val size: Int,
    val hasNext: Boolean,
)

data class PersonResponse(
    val fullName: String,
    /** Null only for an overwritten person ([IdentityResponse.anonymised]). */
    val dateOfBirth: LocalDate?,
    val documentType: String?,
    val documentNumber: String?,
    val phone: String?,
    val email: String?,
    val address: String,
    val relation: String?,
    val stayPurpose: String? = null,
    val stayPurposeDetail: String? = null,
)

data class IdentityResponse(
    val id: String,
    val guestId: String?,
    val checkinGroupId: String?,
    val bookingId: String?,
    val role: String,
    val ageGroup: String,
    val gender: String?,
    val birthYear: Int?,
    val nationality: String?,
    val purged: Boolean,
    val purgeAfter: Instant?,
    val person: PersonResponse?,
    val reservationId: String? = null,
    /** The sealed data was overwritten with placeholders at the guest's request while a booking was open. */
    val anonymised: Boolean = false,
)

data class CheckinGroupResponse(
    val id: String,
    val code: String,
    val checkInDate: LocalDate,
    val checkOutDate: LocalDate,
    val purpose: String,
    val roomPreference: String,
    val otaSource: String?,
    val status: String,
    val expiresAt: Instant,
    val people: List<IdentityResponse>,
    val preferredRoomTypeId: String? = null,
    val preferredRoomTypeName: String? = null,
    val paymentMode: String? = null,
)

/** The guest's own view (`X-Group-Token`): no internal booking or guest ids (G5). */
data class PublicIdentityResponse(
    val id: String,
    val checkinGroupId: String?,
    val role: String,
    val ageGroup: String,
    val gender: String?,
    val birthYear: Int?,
    val nationality: String?,
    val purged: Boolean,
    val purgeAfter: Instant?,
    val person: PersonResponse?,
)

data class PublicCheckinGroupResponse(
    val id: String,
    val code: String,
    val checkInDate: LocalDate,
    val checkOutDate: LocalDate,
    val purpose: String,
    val roomPreference: String?,
    val otaSource: String?,
    val status: String,
    val expiresAt: Instant,
    val people: List<PublicIdentityResponse>,
    val preferredRoomTypeId: String? = null,
    val preferredRoomTypeName: String? = null,
)

data class ReceptionCheckinGroupResponse(
    val group: CheckinGroupResponse,
)

data class CreatedCheckinGroupResponse(
    val groupId: String,
    val code: String,
    val groupToken: String,
)

data class CheckinLinkResponse(
    val url: String,
)

@JsonInclude(JsonInclude.Include.NON_NULL)
data class GuestErrorResponse(
    val code: String,
    val message: String,
    val params: Map<String, Any>? = null,
)
