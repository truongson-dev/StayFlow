package com.diid.stayflow.guest.application.service

import com.diid.stayflow.guest.application.command.PersonInput
import com.diid.stayflow.guest.application.port.outbound.CheckinGroupSecrets
import com.diid.stayflow.guest.application.port.outbound.GuestAccommodation
import com.diid.stayflow.guest.application.port.outbound.GuestAccommodations
import com.diid.stayflow.guest.application.port.outbound.GuestAuthorization
import com.diid.stayflow.guest.application.port.outbound.GuestCurrentActor
import com.diid.stayflow.guest.application.port.outbound.GuestProtectionUnavailable
import com.diid.stayflow.guest.application.port.outbound.PersonalDataProtection
import com.diid.stayflow.guest.application.result.GuestOperationException
import com.diid.stayflow.guest.application.result.GuestOperationFailureKind
import com.diid.stayflow.guest.domain.exception.GuestFailure
import com.diid.stayflow.guest.domain.exception.GuestFailureKind
import com.diid.stayflow.guest.domain.exception.guestConflict
import com.diid.stayflow.guest.domain.exception.guestNotFound
import com.diid.stayflow.guest.domain.model.CheckinGroup
import com.diid.stayflow.guest.domain.model.Guest
import com.diid.stayflow.guest.domain.model.GuestErasure
import com.diid.stayflow.guest.domain.model.GuestIdentity
import com.diid.stayflow.guest.domain.model.GuestProfile
import com.diid.stayflow.guest.domain.model.Person
import com.diid.stayflow.guest.domain.model.PersonDraft
import com.diid.stayflow.guest.domain.port.outbound.CheckinGroupRepository
import com.diid.stayflow.guest.domain.port.outbound.GuestRepository
import com.diid.stayflow.guest.domain.service.GuestCodes
import java.time.Clock
import java.time.Instant
import java.time.LocalDate
import java.util.UUID

/** Seals and opens identities; plaintext exists only in memory for the duration of one call. */
class GuestPeople(
    private val protection: PersonalDataProtection,
) {
    fun create(
        accommodationId: String,
        person: Person,
        now: Instant,
        checkinGroupId: String? = null,
        bookingId: String? = null,
        guestId: String? = null,
        purgeAfter: Instant? = null,
    ): GuestIdentity {
        val id = UUID.randomUUID().toString()
        return GuestIdentity(
            id,
            accommodationId,
            guestId,
            checkinGroupId,
            bookingId,
            person.role,
            person.ageGroup,
            person.gender,
            person.birthYear,
            person.nationality,
            protection.seal(accommodationId, id, person.data),
            hash(accommodationId, person),
            purgeAfter,
            null,
            now,
            now,
        )
    }

    fun reseal(
        identity: GuestIdentity,
        person: Person,
        now: Instant,
    ): GuestIdentity =
        identity.also(::requireNotAnonymised).copy(
            role = person.role,
            ageGroup = person.ageGroup,
            gender = person.gender,
            birthYear = person.birthYear,
            nationality = person.nationality,
            sealed =
                protection.seal(
                    identity.accommodationId,
                    identity.id,
                    person.data.let { data ->
                        if (data.stayPurpose != null) {
                            data
                        } else {
                            this.person(identity).data.let { previous ->
                                data.copy(stayPurpose = previous.stayPurpose, stayPurposeDetail = previous.stayPurposeDetail)
                            }
                        }
                    },
                ),
            identityHash = hash(identity.accommodationId, person),
            updatedAt = now,
        )

    /**
     * [identity] with its sealed payload overwritten by [GuestErasure] placeholders, the document hash cleared (the
     * person can no longer be recognised) and the marker set. The real values are replaced, not kept elsewhere.
     */
    fun anonymise(
        identity: GuestIdentity,
        now: Instant,
    ): GuestIdentity {
        val sealed = identity.sealed ?: purged()
        return identity.copy(
            sealed =
                protection.seal(
                    identity.accommodationId,
                    identity.id,
                    GuestErasure.overwrite(protection.open(identity.accommodationId, identity.id, sealed)),
                ),
            identityHash = null,
            anonymisedAt = now,
            updatedAt = now,
        )
    }

    /** The validated person behind an unpurged identity. */
    fun person(identity: GuestIdentity): Person {
        requireNotAnonymised(identity)
        return Person(
            identity.role,
            identity.ageGroup,
            identity.gender,
            identity.nationality,
            protection.open(identity.accommodationId, identity.id, identity.sealed ?: purged()),
        )
    }

    /** An overwritten identity holds placeholders, not the guest's data: editing it would restore data the guest erased. */
    private fun requireNotAnonymised(identity: GuestIdentity) {
        if (identity.anonymised) {
            guestConflict("GUEST_IDENTITY_ANONYMISED", "The guest asked for the personal data to be erased; collect a new declaration")
        }
    }

    fun hash(
        accommodationId: String,
        person: Person,
    ): String? = person.documentKey?.let { protection.identityHash(accommodationId, it) }

    companion object {
        fun purged(): Nothing = throw GuestFailure("GUEST_IDENTITY_PURGED", GuestFailureKind.GONE, "The identity document was purged")
    }
}
