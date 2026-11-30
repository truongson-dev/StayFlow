package com.diid.stayflow.guest.application.result

import java.time.Instant
import java.time.LocalDate

enum class GuestOperationFailureKind {
    INVALID_INPUT,
    UNAUTHENTICATED,
    FORBIDDEN,
    NOT_FOUND,
    CONFLICT,
    GONE,
    TOO_MANY_REQUESTS,
    UNAVAILABLE,
}

class GuestOperationException(
    val code: String,
    val kind: GuestOperationFailureKind,
    message: String,
    val params: Map<String, Any> = emptyMap(),
) : RuntimeException(message)

data class GuestResult(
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
    /** The personal data was deleted; [fullName] is then empty. A viewer who may not read names never sees this differ. */
    val erased: Boolean = false,
    /** The contact was overwritten with placeholders at the guest's request while a booking was open. */
    val anonymised: Boolean = false,
)

data class GuestPageResult(
    val items: List<GuestResult>,
    val page: Int,
    val size: Int,
    val hasNext: Boolean,
)

/** Contact fields other contexts may show next to a booking. */
data class GuestSummaryResult(
    val id: String,
    val code: String,
    val fullName: String,
    val phone: String?,
    val email: String?,
    val nationality: String?,
    val tags: List<String>,
    val isActive: Boolean,
    /** The personal data was deleted: [fullName] is empty, never another guest's name. */
    val erased: Boolean = false,
)

data class EnsuredGuestResult(
    val guestId: String,
    val code: String,
    val created: Boolean,
)

data class PersonResult(
    val fullName: String,
    /** Null only once the person was overwritten ([IdentityResult.anonymised]). */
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

/** [person] is the decrypted payload, or null once the identity was purged. */
data class IdentityResult(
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
    val person: PersonResult?,
    val reservationId: String? = null,
    /** The sealed data was overwritten with placeholders at the guest's request while a booking was open. */
    val anonymised: Boolean = false,
)

data class CheckinGroupResult(
    val id: String,
    val code: String,
    val checkInDate: LocalDate,
    val checkOutDate: LocalDate,
    val purpose: String,
    val roomPreference: String?,
    val otaSource: String?,
    val status: String,
    val expiresAt: Instant,
    val people: List<IdentityResult>,
    val preferredRoomTypeId: String? = null,
    val preferredRoomTypeName: String? = null,
    /** When the guest declared, the desk first opened it and reception first corrected it (BPMN-04 timing only). */
    val createdAt: Instant? = null,
    val deskOpenedAt: Instant? = null,
    val correctedAt: Instant? = null,
    val paymentMode: String? = null,
)

/** The submitted group reception looked up. */
data class ReceptionCheckinGroupResult(
    val group: CheckinGroupResult,
)

/** [groupToken] is returned only here; the server keeps only its SHA-256 hash. */
data class CreatedCheckinGroupResult(
    val groupId: String,
    val code: String,
    val groupToken: String,
)

/** Public declaration URL; the client generates the QR locally. */
data class CheckinLinkResult(
    val url: String,
)

/** One entry per input person, in input order; merged duplicates share one identity. [ageGroup] is from the birth date. */
data class RegisteredIdentityResult(
    val identityId: String,
    val guestId: String?,
    val ageGroup: String,
)
