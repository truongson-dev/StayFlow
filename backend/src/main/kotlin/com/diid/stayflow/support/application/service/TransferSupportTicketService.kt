package com.diid.stayflow.support.application.service

import com.diid.stayflow.support.application.command.TransferSupportTicketCommand
import com.diid.stayflow.support.application.port.inbound.TransferSupportTicketUseCase
import com.diid.stayflow.support.application.port.outbound.SupportCapability
import com.diid.stayflow.support.application.port.outbound.SupportUnitOfWork
import com.diid.stayflow.support.domain.exception.conflict
import com.diid.stayflow.support.domain.exception.invalid
import com.diid.stayflow.support.domain.model.HandlingParty
import com.diid.stayflow.support.domain.port.outbound.SupportTicketRepository
import java.time.Clock
import java.util.UUID

class TransferSupportTicketService(
    private val work: SupportUnitOfWork,
    private val access: SupportAccess,
    private val tickets: SupportTicketRepository,
    private val notices: SupportTicketNotices,
    private val clock: Clock,
) : TransferSupportTicketUseCase {
    override fun execute(input: TransferSupportTicketCommand) =
        work.execute {
            val (actor, property) = access.scope(input.accommodationId)
            val ticket = access.ticket(input.accommodationId, input.ticketId)
            access.handler(actor, ticket, SupportCapability.TRANSFER)
            val party = HandlingParty.entries.find { it.name == input.handlingParty } ?: invalid("Unknown handling party")
            if (party == HandlingParty.AGENCY && property.agencyId == null) conflict("Accommodation has no agency", "SUPPORT_NO_AGENCY")
            val transferred = tickets.save(ticket.transfer(party, clock.instant()))
            notices.transferred(transferred, property)
            access.result(transferred)
        }
}
