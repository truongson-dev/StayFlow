package com.diid.stayflow.support.application.service

import com.diid.stayflow.support.application.port.inbound.ListSupportInboxUseCase
import com.diid.stayflow.support.application.port.outbound.SupportCapability
import com.diid.stayflow.support.application.port.outbound.SupportIdentity
import com.diid.stayflow.support.application.port.outbound.SupportUnitOfWork
import com.diid.stayflow.support.application.query.ListSupportInboxQuery
import com.diid.stayflow.support.application.result.SupportPage
import com.diid.stayflow.support.domain.port.outbound.SupportTicketRepository

class ListSupportInboxService(
    private val work: SupportUnitOfWork,
    private val identity: SupportIdentity,
    private val tickets: SupportTicketRepository,
    private val access: SupportAccess,
) : ListSupportInboxUseCase {
    override fun execute(input: ListSupportInboxQuery) =
        work.execute {
            val offset = access.pagination(input.page, input.size)
            val actor = identity.current()
            access.permission(actor, SupportCapability.READ)
            val rows =
                tickets.inbox(access.inboxScopes(actor), access.handlingParty(input.handlingParty), offset, input.size + 1)
            SupportPage(access.results(rows.take(input.size)), input.page, input.size, rows.size > input.size)
        }
}
