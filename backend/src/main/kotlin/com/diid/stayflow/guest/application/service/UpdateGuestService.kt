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
import com.diid.stayflow.guest.domain.model.GuestProfile
import com.diid.stayflow.guest.domain.model.GuestSearch
import com.diid.stayflow.guest.domain.port.outbound.GuestRepository
import com.diid.stayflow.guest.domain.service.GuestProfileRules
import java.time.Clock

class UpdateGuestService(
    private val work: GuestUnitOfWork,
    private val access: GuestAccess,
    private val repository: GuestRepository,
    private val profiles: GuestProfiles,
    private val rules: GuestProfileRules,
    private val views: GuestViews,
    private val clock: Clock,
    private val audit: GuestAuditTrail,
    private val boundary: GuestBoundary,
) : UpdateGuestUseCase {
    override fun execute(command: UpdateGuestCommand): GuestResult =
        boundary.execute {
            work.execute {
                access.staff(command.accommodationId, GuestAccess.GUEST_UPDATE)
                repository.lockProfiles(command.accommodationId)
                val current = repository.find(command.accommodationId, command.guestId) ?: guestNotFound()
                val old = current.profile
                // An overwritten contact holds placeholders: re-typing it would restore what the guest asked to erase.
                if (current.anonymised &&
                    listOf(command.fullName, command.phone, command.email, command.note).any { it is PatchValue.Replace }
                ) {
                    guestConflict("GUEST_IDENTITY_ANONYMISED", "The guest asked for the personal data to be erased; create a new profile")
                }
                val profile =
                    GuestProfile(
                        command.fullName.patch(old.fullName) { rules.fullName(it) },
                        command.phone.patch(old.phone) { rules.phone(it) },
                        command.email.patch(old.email) { rules.email(it) },
                        command.nationality.patch(old.nationality) { rules.nationality(it) },
                        command.source.patch(old.source) { it?.let(rules::source) ?: invalidGuestInput("source", "source is required") },
                        command.tags.patch(old.tags) { rules.tags(it) },
                        command.note.patch(old.note) { rules.note(it) },
                    )
                val active = command.isActive.patch(current.isActive) { it ?: invalidGuestInput("isActive", "isActive is required") }
                if (!current.anonymised) profiles.requireUnique(command.accommodationId, profile, current.id)
                val updated = current.copy(profile = profile, isActive = active, updatedAt = clock.instant())
                repository.update(updated)
                val changed =
                    listOfNotNull(
                        "fullName".takeIf { old.fullName != profile.fullName },
                        "phone".takeIf { old.phone != profile.phone },
                        "email".takeIf { old.email != profile.email },
                        "nationality".takeIf { old.nationality != profile.nationality },
                        "source".takeIf { old.source != profile.source },
                        "tags".takeIf { old.tags != profile.tags },
                        "note".takeIf { old.note != profile.note },
                        "isActive".takeIf { current.isActive != active },
                    )
                if (changed.isNotEmpty()) {
                    audit.record(
                        command.accommodationId,
                        "updated",
                        "guest",
                        updated.id,
                        updated.updatedAt,
                        details = mapOf("changedFields" to changed),
                    )
                }
                views.guest(updated)
            }
        }

    private fun <T, R> PatchValue<T>.patch(
        current: R,
        convert: (T?) -> R,
    ): R =
        when (this) {
            PatchValue.Keep -> current
            is PatchValue.Replace -> convert(value)
        }
}
