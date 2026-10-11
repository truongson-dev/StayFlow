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

/** Profile creation shared by staff and Booking: one advisory lock guards codes and contact uniqueness. */
class GuestProfiles(
    private val repository: GuestRepository,
) {
    fun requireUnique(
        accommodationId: String,
        profile: GuestProfile,
        exceptId: String? = null,
    ) {
        profile.phone
            ?.let { repository.findByPhone(accommodationId, it) }
            ?.takeIf { it.id != exceptId }
            ?.let { duplicate("phone") }
        profile.email
            ?.let { repository.findByEmail(accommodationId, it) }
            ?.takeIf { it.id != exceptId }
            ?.let { duplicate("email") }
    }

    fun create(
        accommodation: GuestAccommodation,
        profile: GuestProfile,
        now: Instant,
    ): Guest {
        repository.lockProfiles(accommodation.id)
        requireUnique(accommodation.id, profile)
        val year = now.atZone(accommodation.zone).year
        val code = GuestCodes.next(year, repository.highestSequence(accommodation.id, GuestCodes.prefix(year)))
        return Guest(UUID.randomUUID().toString(), accommodation.id, code, profile, true, now, now).also(repository::insert)
    }

    private fun duplicate(field: String): Nothing =
        guestConflict("GUEST_DUPLICATE", "Another guest already uses this $field", mapOf("field" to field))
}
