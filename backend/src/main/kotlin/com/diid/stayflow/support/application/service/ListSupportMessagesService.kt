package com.diid.stayflow.support.application.service

import com.diid.stayflow.support.application.port.inbound.ListSupportMessagesUseCase
import com.diid.stayflow.support.application.port.outbound.SupportUnitOfWork
import com.diid.stayflow.support.application.query.ListSupportMessagesQuery
import com.diid.stayflow.support.application.result.SupportPage
import com.diid.stayflow.support.domain.port.outbound.SupportTicketRepository

class ListSupportMessagesService(
    private val work: SupportUnitOfWork,
    private val access: SupportAccess,
    private val tickets: SupportTicketRepository,
) : ListSupportMessagesUseCase {
    override fun execute(input: ListSupportMessagesQuery) =
        work.execute {
            val offset = access.pagination(input.page, input.size)
            val (actor, ticket) = access.resolve(input.accommodationId, input.ticketId)
            val rows = tickets.messages(input.ticketId, offset, input.size + 1, access.messageVisibility(actor, input.internal))
            SupportPage(access.results(ticket, rows.take(input.size)), input.page, input.size, rows.size > input.size)
        }
}
