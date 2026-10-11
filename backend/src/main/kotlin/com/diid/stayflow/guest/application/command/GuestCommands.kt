package com.diid.stayflow.guest.application.command

import java.time.Instant
import java.time.LocalDate

/** The authenticated caller as Authentication reports it. */
data class GuestActor(
    val type: String,
    val id: String,
    val accommodationId: String?,
)

/** PATCH field: [Keep] leaves the stored value, [Replace] writes the value (null clears it). */
sealed interface PatchValue<out T> {
    data object Keep : PatchValue<Nothing>

    data class Replace<T>(
        val value: T?,
    ) : PatchValue<T>
}

data class CreateGuestCommand(
    val accommodationId: String,
    val fullName: String?,
    val phone: String?,
    val email: String?,
    val nationality: String?,
    val source: String?,
    val tags: List<String>?,
    val note: String?,
)

data class UpdateGuestCommand(
    val accommodationId: String,
    val guestId: String,
    val fullName: PatchValue<String> = PatchValue.Keep,
    val phone: PatchValue<String> = PatchValue.Keep,
    val email: PatchValue<String> = PatchValue.Keep,
    val nationality: PatchValue<String> = PatchValue.Keep,
    val source: PatchValue<String> = PatchValue.Keep,
    val tags: PatchValue<List<String>> = PatchValue.Keep,
    val note: PatchValue<String> = PatchValue.Keep,
    val isActive: PatchValue<Boolean> = PatchValue.Keep,
)

/** Personal fields as typed; `gender` is `female`, `male` or `other`, `nationality` ISO 3166 alpha-2. */
data class PersonInput(
    val fullName: String?,
    val dateOfBirth: String?,
    val documentType: String?,
    val documentNumber: String?,
    val phone: String? = null,
    val email: String? = null,
    val address: String?,
    val relation: String? = null,
    val gender: String? = null,
    val nationality: String?,
    val stayPurpose: String? = null,
    val stayPurposeDetail: String? = null,
)

data class CreateCheckinGroupCommand(
    val accommodationId: String,
    val checkInDate: LocalDate,
    val checkOutDate: LocalDate,
    val purpose: String?,
    val roomPreference: String?,
    val otaSource: String?,
    val representative: PersonInput,
    val members: List<PersonInput> = emptyList(),
    val preferredRoomTypeId: String? = null,
    val idempotencyKey: String? = null,
    val purposeDetail: String? = null,
    val paymentMode: String? = null,
)

/** Every self-service call names its group only through the secret token the guest's browser holds. */
data class CheckinGroupTokenCommand(
    val accommodationId: String,
    val groupToken: String?,
)

/**
 * One person checking in. [identityId] reuses a declared identity (e.g. from a check-in group), [guestId] links
 * the long-lived profile reception confirmed, [role] is `REPRESENTATIVE` or `MEMBER`, and [ageGroup]
 * (`ADULT`/`CHILD`), when given, must match the age from the birth date (CI-02).
 */
data class StayPersonInput(
    val role: String,
    val person: PersonInput,
    val identityId: String? = null,
    val guestId: String? = null,
    val ageGroup: String? = null,
)

data class RegisterStayIdentitiesCommand(
    val accommodationId: String,
    val bookingId: String?,
    val people: List<StayPersonInput>,
)

data class MarkCheckinGroupUsedCommand(
    val accommodationId: String,
    val groupId: String,
)

data class ScheduleIdentityPurgeCommand(
    val accommodationId: String,
    val bookingId: String,
    val closedAt: Instant,
    val bookerGuestId: String? = null,
)

/**
 * `source` is one of the profile sources and defaults to `DIRECT`. A phone or email reuses the profile holding it only
 * under the same name (case and spacing aside); otherwise a new profile is created without that contact (CI-01). With
 * [sameNameOnPhone], a phone held under another name is refused with `GUEST_PROFILE_PHONE_TAKEN` instead.
 */
data class EnsureGuestProfileCommand(
    val accommodationId: String,
    val fullName: String,
    val phone: String? = null,
    val email: String? = null,
    val nationality: String? = null,
    val source: String? = null,
    val sameNameOnPhone: Boolean = false,
)
