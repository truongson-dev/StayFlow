package com.diid.stayflow.support.application.service

import com.diid.stayflow.support.application.port.inbound.ListAgencyTicketsUseCase
import com.diid.stayflow.support.application.port.outbound.SupportUnitOfWork
import com.diid.stayflow.support.application.query.ListAgencyTicketsQuery
import com.diid.stayflow.support.application.result.SupportPage
import com.diid.stayflow.support.domain.port.outbound.SupportTicketRepository

class ListAgencyTicketsService(
    private val work: SupportUnitOfWork,
    private val access: SupportAccess,
    private val tickets: SupportTicketRepository,
) : ListAgencyTicketsUseCase {
    override fun execute(input: ListAgencyTicketsQuery) =
        work.execute {
            val offset = access.pagination(input.page, input.size)
            val rows = tickets.listAgency(access.agencyTicketsOf(), offset, input.size + 1)
            SupportPage(access.results(rows.take(input.size)), input.page, input.size, rows.size > input.size)
        }
}
