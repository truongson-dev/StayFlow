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

class ReadGuestSummariesService(
    private val work: GuestUnitOfWork,
    private val repository: GuestRepository,
    private val views: GuestViews,
    private val boundary: GuestBoundary,
) : ReadGuestSummariesUseCase {
    override fun execute(
        accommodationId: String,
        guestIds: Collection<String>,
    ): List<GuestSummaryResult> =
        boundary.execute {
            if (guestIds.isEmpty()) return@execute emptyList()
            work.execute { repository.findAll(accommodationId, guestIds.toSet()).map(views::summary) }
        }
}
