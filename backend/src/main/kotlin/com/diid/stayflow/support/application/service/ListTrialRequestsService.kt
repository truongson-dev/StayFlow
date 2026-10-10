package com.diid.stayflow.support.application.service

import com.diid.stayflow.support.application.port.inbound.ListTrialRequestsUseCase
import com.diid.stayflow.support.application.port.outbound.SupportCapability
import com.diid.stayflow.support.application.port.outbound.SupportUnitOfWork
import com.diid.stayflow.support.application.query.ListTrialRequestsQuery
import com.diid.stayflow.support.application.result.TrialRequestPage
import com.diid.stayflow.support.domain.exception.invalid
import com.diid.stayflow.support.domain.model.TicketSenderType
import com.diid.stayflow.support.domain.model.TrialRequestFilter
import com.diid.stayflow.support.domain.model.TrialRequestStatus
import com.diid.stayflow.support.domain.port.outbound.TrialRequestRepository

class ListTrialRequestsService(
    private val work: SupportUnitOfWork,
    private val access: TrialRequestAccess,
    private val requests: TrialRequestRepository,
    private val results: TrialRequestResults,
) : ListTrialRequestsUseCase {
    override fun execute(input: ListTrialRequestsQuery) =
        work.execute {
            val offset = access.pagination(input.page, input.size)
            val actor = access.actor(SupportCapability.TRIAL_READ)
            val status =
                input.status?.let { value ->
                    TrialRequestStatus.entries.find { it.name == value } ?: invalid("Unknown trial request status")
                }
            if (input.from != null && input.to != null && !input.from.isBefore(input.to)) invalid("Invalid trial request date range")
            val search = input.search?.trim()?.takeIf { it.isNotEmpty() }
            if (search != null && search.length > 500) invalid("Search is too long")
            if (input.mine && actor.sender.type != TicketSenderType.AGENCY) invalid("Only an Agency can filter its trial requests")
            val filter =
                TrialRequestFilter(
                    status,
                    search,
                    input.from,
                    input.to,
                    actor.scopeSender,
                    claimedByAgencyId = if (input.mine) actor.agencyOrganizationId else null,
                    allowedIds = actor.agencyTrialRequestIds,
                )
            // Ownership comes from the authenticated actor; contact visibility still follows the existing policy.
            val rows = requests.list(filter, offset, input.size + 1)
            val counts = requests.counts(filter)
            TrialRequestPage(
                results.of(actor, rows.take(input.size)),
                input.page,
                input.size,
                rows.size > input.size,
                if (status == null) counts.values.sum() else counts[status] ?: 0L,
                TrialRequestStatus.entries.associate { it.name to (counts[it] ?: 0L) },
            )
        }
}
