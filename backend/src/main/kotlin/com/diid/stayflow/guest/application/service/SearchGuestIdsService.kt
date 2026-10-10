package com.diid.stayflow.guest.application.service

import com.diid.stayflow.guest.application.port.inbound.SearchGuestIdsUseCase
import com.diid.stayflow.guest.application.port.outbound.GuestUnitOfWork
import com.diid.stayflow.guest.domain.exception.invalidGuestInput
import com.diid.stayflow.guest.domain.model.GuestSearch
import com.diid.stayflow.guest.domain.port.outbound.GuestRepository

class SearchGuestIdsService(
    private val work: GuestUnitOfWork,
    private val repository: GuestRepository,
    private val boundary: GuestBoundary,
) : SearchGuestIdsUseCase {
    override fun execute(
        accommodationId: String,
        text: String,
        limit: Int,
    ): List<String> =
        boundary.execute {
            if (accommodationId.isBlank()) invalidGuestInput("accommodationId", "Accommodation is required")
            if (limit !in 1..MAX_LIMIT) invalidGuestInput("limit", "Limit must be between 1 and $MAX_LIMIT")
            val search = text.trim().takeIf { it.isNotEmpty() } ?: return@execute emptyList()
            work.execute {
                repository.search(accommodationId, GuestSearch(search, null, null, 0, limit)).items.map { it.id }
            }
        }

    private companion object {
        const val MAX_LIMIT = 1000
    }
}
