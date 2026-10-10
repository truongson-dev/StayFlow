package com.diid.stayflow.guest.domain.model

import java.time.Instant
import java.time.LocalDate

enum class IdentityRole {
    REPRESENTATIVE,
    MEMBER,
}

enum class AgeGroup {
    ADULT,
    CHILD,
}

enum class Gender(
    val wire: String,
) {
    FEMALE("female"),
    MALE("male"),
    OTHER("other"),
    ;

    companion object {
        fun fromWire(value: String): Gender? = entries.firstOrNull { it.wire == value }
    }
}

/** Unvalidated personal fields as a guest or receptionist typed them. */
data class PersonDraft(
    val fullName: String?,
    val dateOfBirth: String?,
    val documentType: String?,
    val documentNumber: String?,
    val phone: String?,
    val email: String?,
    val address: String?,
    val relation: String?,
    val gender: String?,
    val nationality: String?,
    val stayPurpose: String? = null,
    val stayPurposeDetail: String? = null,
)

/**
 * The encrypted payload of one identity: exactly the fields the contract seals. [dateOfBirth] is null only once the
 * payload was overwritten at the guest's request ([GuestErasure]); a real declaration always has one.
 */
data class PersonalData(
    val fullName: String,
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

/** Normalized document identity; equal keys denote the same person inside one accommodation. */
data class DocumentKey(
    val documentType: String,
    val documentNumber: String,
)

/** A validated person plus the attributes kept after purge for statistics. */
data class Person(
    val role: IdentityRole,
    val ageGroup: AgeGroup,
    val gender: Gender?,
    val nationality: String?,
    val data: PersonalData,
) {
    val birthYear: Int? get() = data.dateOfBirth?.year

    val documentKey: DocumentKey?
        get() = data.documentNumber?.let { DocumentKey(requireNotNull(data.documentType), it) }
}

data class SealedPersonalData(
    val keyId: String,
    val nonce: String,
    val ciphertext: String,
)

data class GuestIdentity(
    val id: String,
    val accommodationId: String,
    val guestId: String?,
    val checkinGroupId: String?,
    val bookingId: String?,
    val role: IdentityRole,
    val ageGroup: AgeGroup,
    val gender: Gender?,
    val birthYear: Int?,
    val nationality: String?,
    val sealed: SealedPersonalData?,
    val identityHash: String?,
    val purgeAfter: Instant?,
    val purgedAt: Instant?,
    val createdAt: Instant,
    val updatedAt: Instant,
    val reservationId: String? = null,
    val isPrimary: Boolean = false,
    /** When the sealed data was overwritten with placeholders at the guest's request while a booking was open. */
    val anonymisedAt: Instant? = null,
) {
    val purged: Boolean get() = purgedAt != null

    /** Overwritten but not yet deleted: the sealed payload holds [GuestErasure] placeholders, not the guest's data. */
    val anonymised: Boolean get() = anonymisedAt != null && purgedAt == null
}

/**
 * Identifies one queued row for the purge job without exposing any personal data: a stay identity with the booking it
 * belongs to, or a guest profile ([profile]).
 */
data class PurgeCandidate(
    val id: String,
    val accommodationId: String,
    val bookingId: String? = null,
    val profile: Boolean = false,
)
