package com.diid.stayflow.guest.application.service

import com.diid.stayflow.guest.application.command.CreateGuestCommand
import com.diid.stayflow.guest.application.command.EnsureGuestProfileCommand
import com.diid.stayflow.guest.application.command.PatchValue
import com.diid.stayflow.guest.application.command.UpdateGuestCommand
import com.diid.stayflow.guest.application.port.inbound.CreateGuestUseCase
import com.diid.stayflow.guest.application.port.inbound.EnsureGuestProfileUseCase
import com.diid.stayflow.guest.application.port.inbound.ListGuestsUseCase
import com.diid.stayflow.guest.application.port.inbound.ReadGuestSummariesUseCase
import com.diid.stayflow.guest.application.port.inbound.ReadGuestUseCase
import com.diid.stayflow.guest.application.port.inbound.UpdateGuestUseCase
import com.diid.stayflow.guest.application.port.outbound.GuestUnitOfWork
import com.diid.stayflow.guest.application.query.GuestQuery
import com.diid.stayflow.guest.application.query.ListGuestsQuery
import com.diid.stayflow.guest.application.result.EnsuredGuestResult
import com.diid.stayflow.guest.application.result.GuestPageResult
import com.diid.stayflow.guest.application.result.GuestResult
import com.diid.stayflow.guest.application.result.GuestSummaryResult
import com.diid.stayflow.guest.domain.exception.guestConflict
import com.diid.stayflow.guest.domain.exception.guestNotFound
import com.diid.stayflow.guest.domain.exception.invalidGuestInput
import com.diid.stayflow.guest.domain.model.Guest
import com.diid.stayflow.guest.domain.model.GuestProfile
import com.diid.stayflow.guest.domain.model.GuestSearch
import com.diid.stayflow.guest.domain.port.outbound.GuestRepository
import com.diid.stayflow.guest.domain.service.GuestProfileRules
import java.time.Clock

class EnsureGuestProfileService(
    private val work: GuestUnitOfWork,
    private val access: GuestAccess,
    private val repository: GuestRepository,
    private val profiles: GuestProfiles,
    private val rules: GuestProfileRules,
    private val clock: Clock,
    private val audit: GuestAuditTrail,
    private val boundary: GuestBoundary,
) : EnsureGuestProfileUseCase,
    com.diid.stayflow.guest.application.port.inbound.ValidateGuestProfileUseCase {
    override fun execute(command: EnsureGuestProfileCommand): EnsuredGuestResult = requireNotNull(resolve(command, create = true))

    override fun validate(command: EnsureGuestProfileCommand): EnsuredGuestResult? = resolve(command, create = false)

    private fun resolve(
        command: EnsureGuestProfileCommand,
        create: Boolean,
    ): EnsuredGuestResult? =
        boundary.execute {
            rules.fullName(command.fullName)
            val phone = rules.phone(command.phone)
            val email = rules.email(command.email)
            work.execute {
                val accommodation = access.system(command.accommodationId)
                repository.lockProfiles(accommodation.id)
                val byPhone = phone?.let { repository.findByPhone(accommodation.id, it) }
                val byEmail = email?.let { repository.findByEmail(accommodation.id, it) }
                val sameName = { guest: Guest -> rules.sameName(guest.profile.fullName, command.fullName) }
                if (byPhone != null && command.sameNameOnPhone && !sameName(byPhone)) {
                    // Only the existing profile's id and name: the desk decides whether this is the same person.
                    guestConflict(
                        "GUEST_PROFILE_PHONE_TAKEN",
                        "The phone belongs to another guest",
                        mapOf("field" to "phone", "guestId" to byPhone.id, "guestName" to byPhone.profile.fullName),
                    )
                }
                // CI-01: a contact finds a profile only under the same name. Someone else who gave that phone or email
                // gets a profile of their own, without the contact the other profile already holds.
                val existing = listOfNotNull(byPhone, byEmail).firstOrNull(sameName)
                if (existing != null) return@execute EnsuredGuestResult(existing.id, existing.code, false)
                val profile =
                    GuestProfile(
                        rules.fullName(command.fullName),
                        phone.takeIf { byPhone == null },
                        email.takeIf { byEmail == null },
                        rules.nationality(command.nationality),
                        rules.source(command.source),
                        emptyList(),
                        null,
                    )
                if (!create) return@execute null
                val guest = profiles.create(accommodation, profile, clock.instant())
                audit.record(
                    accommodation.id,
                    "created",
                    "guest",
                    guest.id,
                    guest.createdAt,
                    details = mapOf("source" to "booking"),
                    actorType = "SYSTEM",
                )
                EnsuredGuestResult(guest.id, guest.code, true)
            }
        }
}
