package com.diid.stayflow.support.application.service

import com.diid.stayflow.support.application.port.inbound.ListSupportTicketsUseCase
import com.diid.stayflow.support.application.port.outbound.SupportUnitOfWork
import com.diid.stayflow.support.application.query.ListSupportTicketsQuery
import com.diid.stayflow.support.application.result.SupportPage
import com.diid.stayflow.support.domain.port.outbound.SupportTicketRepository
import java.time.Clock
import java.util.UUID

class ListSupportTicketsService(
    private val work: SupportUnitOfWork,
    private val access: SupportAccess,
    private val tickets: SupportTicketRepository,
    private val clock: Clock,
) : ListSupportTicketsUseCase {
    override fun execute(input: ListSupportTicketsQuery) =
        work.execute {
            val offset = access.pagination(input.page, input.size)
            access.scope(input.accommodationId)
            val rows = tickets.list(input.accommodationId, offset, input.size + 1)
            SupportPage(access.results(rows.take(input.size)), input.page, input.size, rows.size > input.size)
        }
}
