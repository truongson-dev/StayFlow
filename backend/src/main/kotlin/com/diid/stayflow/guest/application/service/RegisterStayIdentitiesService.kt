package com.diid.stayflow.guest.application.service

import com.diid.stayflow.guest.application.command.MarkCheckinGroupUsedCommand
import com.diid.stayflow.guest.application.command.RegisterStayIdentitiesCommand
import com.diid.stayflow.guest.application.command.ScheduleIdentityPurgeCommand
import com.diid.stayflow.guest.application.port.inbound.MarkCheckinGroupUsedUseCase
import com.diid.stayflow.guest.application.port.inbound.PurgeGuestIdentitiesUseCase
import com.diid.stayflow.guest.application.port.inbound.ReadCheckinGroupForReceptionUseCase
import com.diid.stayflow.guest.application.port.inbound.ReadCheckinGroupUseCase
import com.diid.stayflow.guest.application.port.inbound.ReadGuestIdentityUseCase
import com.diid.stayflow.guest.application.port.inbound.RecognizeReturningGuestUseCase
import com.diid.stayflow.guest.application.port.inbound.RegisterStayIdentitiesUseCase
import com.diid.stayflow.guest.application.port.inbound.ScheduleIdentityPurgeUseCase
import com.diid.stayflow.guest.application.port.outbound.GuestRetentionPolicies
import com.diid.stayflow.guest.application.port.outbound.GuestUnitOfWork
import com.diid.stayflow.guest.application.port.outbound.PersonalDataProtection
import com.diid.stayflow.guest.application.query.CheckinGroupCodeQuery
import com.diid.stayflow.guest.application.query.GuestIdentityQuery
import com.diid.stayflow.guest.application.query.RecognizeGuestQuery
import com.diid.stayflow.guest.application.result.IdentityResult
import com.diid.stayflow.guest.application.result.ReceptionCheckinGroupResult
import com.diid.stayflow.guest.application.result.RegisteredIdentityResult
import com.diid.stayflow.guest.domain.exception.guestConflict
import com.diid.stayflow.guest.domain.exception.guestNotFound
import com.diid.stayflow.guest.domain.exception.invalidGuestInput
import com.diid.stayflow.guest.domain.model.AgeGroup
import com.diid.stayflow.guest.domain.model.IdentityRole
import com.diid.stayflow.guest.domain.port.outbound.CheckinGroupRepository
import com.diid.stayflow.guest.domain.port.outbound.GuestIdentityRepository
import com.diid.stayflow.guest.domain.port.outbound.GuestRepository
import com.diid.stayflow.guest.domain.service.CheckinGroupRules
import com.diid.stayflow.guest.domain.service.IdentityMerge
import com.diid.stayflow.guest.domain.service.PersonRules
import java.time.Clock
import java.time.Duration
import java.time.Instant
import java.util.Locale

/**
 * Check-in registration for Booking. People sharing a document merge into one identity; a supplied identity
 * (e.g. declared in a check-in group) is re-sealed with the confirmed data, and binding to the booking cancels
 * any pending purge until checkout schedules a new one.
 */
class RegisterStayIdentitiesService(
    private val work: GuestUnitOfWork,
    private val access: GuestAccess,
    private val guests: GuestRepository,
    private val identities: GuestIdentityRepository,
    private val people: GuestPeople,
    private val personRules: PersonRules,
    private val merge: IdentityMerge,
    private val clock: Clock,
    private val audit: GuestAuditTrail,
    private val boundary: GuestBoundary,
) : RegisterStayIdentitiesUseCase {
    override fun execute(command: RegisterStayIdentitiesCommand): List<RegisteredIdentityResult> =
        boundary.execute {
            if (command.people.isEmpty()) invalidGuestInput("people", "At least one person is required")
            work.execute {
                val accommodation = access.system(command.accommodationId)
                guests.lockProfiles(accommodation.id)
                val now = clock.instant()
                val today = clock.today(accommodation)
                val validated =
                    command.people.mapIndexed { index, input ->
                        val role = enumValue<IdentityRole>(input.role, "people[$index].role")
                        val age = input.ageGroup?.let { enumValue<AgeGroup>(it, "people[$index].ageGroup") }
                        personRules.validate(input.person.draft(), role, today, "people[$index]", age)
                    }
                val merged = merge.merge(validated)
                val identityIds = arrayOfNulls<String>(merged.people.size)
                val guestIds = arrayOfNulls<String>(merged.people.size)
                command.people.forEachIndexed { index, input ->
                    val target = merged.positions[index]
                    identityIds[target] = agree("identityId", identityIds[target], input.identityId)
                    guestIds[target] = agree("guestId", guestIds[target], input.guestId)
                }
                // Stable lock order also covers two receptions selecting the same people in opposite order.
                val suppliedPeople =
                    identityIds.filterNotNull().distinct().sorted().associateWith { id ->
                        identities.find(accommodation.id, id, lock = true)?.also { identity ->
                            if (identity.purged) GuestPeople.purged()
                            if (identity.bookingId != null && identity.bookingId != command.bookingId) {
                                guestConflict("GUEST_CONFLICT", "The identity belongs to another booking")
                            }
                        } ?: guestNotFound()
                    }
                val bound = command.bookingId?.let { identities.findByBooking(accommodation.id, it).filter { !it.purged } }.orEmpty()
                val stored =
                    merged.people.mapIndexed { index, person ->
                        val guestId = guestIds[index]?.also { guests.find(accommodation.id, it) ?: guestNotFound() }
                        val supplied = identityIds[index]?.let(suppliedPeople::getValue)
                        // A document already registered on this booking is that person, even when another declared
                        // entry is picked for them: Booking then sees the seated identity and refuses a second room.
                        val existing =
                            people.hash(accommodation.id, person)?.let { hash ->
                                bound.firstOrNull { it.identityHash == hash && it.id != supplied?.id }
                            } ?: supplied
                        val identity =
                            if (existing == null) {
                                people
                                    .create(accommodation.id, person, now, bookingId = command.bookingId, guestId = guestId)
                                    .also(identities::insert)
                            } else {
                                // A declared identity keeps its role in the group; the stay's primary is Booking's.
                                val role = if (existing.checkinGroupId != null) existing.role else person.role
                                people
                                    .reseal(existing, person, now)
                                    .copy(
                                        role = role,
                                        bookingId = command.bookingId,
                                        guestId = guestId ?: existing.guestId,
                                        purgeAfter = null,
                                    ).also(identities::update)
                            }
                        identity.guestId?.let { fillNationality(accommodation.id, it, identity.nationality, now) }
                        RegisteredIdentityResult(identity.id, identity.guestId, person.ageGroup.name)
                    }
                // A typed person who is the booking's own profile (`guestId` without a declared identity): the profile
                // takes the contact it still lacks; one it already holds is never replaced (the stay keeps what was typed).
                command.people.forEachIndexed { index, input ->
                    val guestId = input.guestId
                    if (input.identityId == null && guestId != null) {
                        val data = validated[index].data
                        fillContact(accommodation.id, guestId, data.phone, data.email, now)
                    }
                }
                merged.positions.map { stored[it] }
            }
        }

    /**
     * R6-web-06: the profile a booking made from the booker's name and phone has no nationality; the person's checked
     * document does. A profile without one takes the nationality of the stay identity linked to it, so the guest list
     * shows it. A nationality the desk already keeps on the profile is never overwritten.
     */
    private fun fillNationality(
        accommodationId: String,
        guestId: String,
        nationality: String?,
        now: Instant,
    ) {
        if (nationality != null) guests.fillNationality(accommodationId, guestId, nationality, now)
    }

    /**
     * Fills the phone or email a profile has none of. A contact another profile of the hotel already holds, or a profile
     * whose personal data was purged, stays out: the stay identity keeps what was typed either way.
     */
    private fun fillContact(
        accommodationId: String,
        guestId: String,
        phone: String?,
        email: String?,
        now: Instant,
    ) {
        if (phone == null && email == null) return
        val guest = guests.find(accommodationId, guestId) ?: guestNotFound()
        // A deleted or overwritten profile takes no contact: the guest asked for it to be erased.
        if (guest.erased || guest.anonymised) return
        val profile = guest.profile
        val newPhone = phone?.takeIf { profile.phone == null && guests.findByPhone(accommodationId, it) == null }
        val newEmail = email?.takeIf { profile.email == null && guests.findByEmail(accommodationId, it) == null }
        if (newPhone == null && newEmail == null) return
        guests.update(
            guest.copy(profile = profile.copy(phone = newPhone ?: profile.phone, email = newEmail ?: profile.email), updatedAt = now),
        )
        audit.record(
            accommodationId,
            "updated",
            "guest",
            guestId,
            now,
            details = mapOf("changedFields" to listOfNotNull("phone".takeIf { newPhone != null }, "email".takeIf { newEmail != null })),
            actorType = "SYSTEM",
        )
    }

    private fun agree(
        field: String,
        first: String?,
        second: String?,
    ): String? {
        if (first == null || second == null || first == second) return first ?: second
        guestConflict("GUEST_DUPLICATE_IDENTITY", "Two entries share a document but disagree on $field", mapOf("conflictField" to field))
    }

    private inline fun <reified T : Enum<T>> enumValue(
        value: String,
        field: String,
    ): T = enumValues<T>().firstOrNull { it.name == value } ?: invalidGuestInput(field, "$field is not supported")
}
