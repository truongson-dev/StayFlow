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

class ListGuestsService(
    private val work: GuestUnitOfWork,
    private val access: GuestAccess,
    private val repository: GuestRepository,
    private val views: GuestViews,
    private val boundary: GuestBoundary,
) : ListGuestsUseCase {
    override fun execute(query: ListGuestsQuery): GuestPageResult =
        boundary.execute {
            if (query.page < 0) invalidGuestInput("page", "page must not be negative")
            if (query.size !in 1..100) invalidGuestInput("size", "size must be between 1 and 100")
            val source = query.source?.let { GuestProfileRules().source(it) }
            val text = GuestProfileRules.text(query.q)?.take(120)
            val tag =
                query.tag
                    ?.trim()
                    ?.uppercase()
                    ?.ifEmpty { null }
            work.execute {
                access.staff(query.accommodationId, GuestAccess.GUEST_READ)
                val page = repository.search(query.accommodationId, GuestSearch(text, tag, source, query.page, query.size))
                GuestPageResult(page.items.map(views::guest), query.page, query.size, page.hasNext)
            }
        }
}
