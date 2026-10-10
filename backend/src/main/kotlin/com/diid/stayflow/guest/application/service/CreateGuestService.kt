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
import com.diid.stayflow.guest.domain.exception.guestNotFound
import com.diid.stayflow.guest.domain.exception.invalidGuestInput
import com.diid.stayflow.guest.domain.model.GuestProfile
import com.diid.stayflow.guest.domain.model.GuestSearch
import com.diid.stayflow.guest.domain.port.outbound.GuestRepository
import com.diid.stayflow.guest.domain.service.GuestProfileRules
import java.time.Clock

class CreateGuestService(
    private val work: GuestUnitOfWork,
    private val access: GuestAccess,
    private val profiles: GuestProfiles,
    private val rules: GuestProfileRules,
    private val views: GuestViews,
    private val clock: Clock,
    private val audit: GuestAuditTrail,
    private val boundary: GuestBoundary,
) : CreateGuestUseCase {
    override fun execute(command: CreateGuestCommand): GuestResult =
        boundary.execute {
            val profile =
                GuestProfile(
                    rules.fullName(command.fullName),
                    rules.phone(command.phone),
                    rules.email(command.email),
                    rules.nationality(command.nationality),
                    rules.source(command.source),
                    rules.tags(command.tags),
                    rules.note(command.note),
                )
            work.execute {
                val accommodation = access.staff(command.accommodationId, GuestAccess.GUEST_CREATE)
                val now = clock.instant()
                val created = profiles.create(accommodation, profile, now)
                audit.record(accommodation.id, "created", "guest", created.id, now)
                views.guest(created)
            }
        }
}
