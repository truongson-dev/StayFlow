package com.diid.stayflow.support.application.service

import com.diid.stayflow.support.application.port.inbound.CountOpenSupportTicketsUseCase
import com.diid.stayflow.support.application.port.outbound.SupportCapability
import com.diid.stayflow.support.application.port.outbound.SupportIdentity
import com.diid.stayflow.support.application.port.outbound.SupportUnitOfWork
import com.diid.stayflow.support.application.query.CountOpenSupportTicketsQuery
import com.diid.stayflow.support.application.result.SupportOpenCountResult
import com.diid.stayflow.support.domain.port.outbound.SupportTicketRepository

/** How many of the tickets the actor may list (the inbox) are not yet completed: the Console sidebar count. */
class CountOpenSupportTicketsService(
    private val work: SupportUnitOfWork,
    private val identity: SupportIdentity,
    private val tickets: SupportTicketRepository,
    private val access: SupportAccess,
) : CountOpenSupportTicketsUseCase {
    override fun execute(input: CountOpenSupportTicketsQuery) =
        work.execute {
            val actor = identity.current()
            access.permission(actor, SupportCapability.READ)
            val party = access.handlingParty(input.handlingParty)
            val listed = access.inboxScopes(actor)
            val scopes = input.accommodationId?.let { id -> listed?.intersect(setOf(id)) ?: setOf(id) } ?: listed
            SupportOpenCountResult(tickets.countOpen(scopes, party))
        }
}
