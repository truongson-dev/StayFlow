package com.diid.stayflow.support.application.service

import com.diid.stayflow.support.application.command.OpenSupportTicketCommand
import com.diid.stayflow.support.application.port.inbound.OpenSupportTicketUseCase
import com.diid.stayflow.support.application.port.outbound.SupportUnitOfWork
import com.diid.stayflow.support.domain.exception.conflict
import com.diid.stayflow.support.domain.exception.forbidden
import com.diid.stayflow.support.domain.exception.invalid
import com.diid.stayflow.support.domain.model.HandlingParty
import com.diid.stayflow.support.domain.model.SupportTicket
import com.diid.stayflow.support.domain.model.SupportTicketCode
import com.diid.stayflow.support.domain.model.TicketCategory
import com.diid.stayflow.support.domain.model.TicketSenderType
import com.diid.stayflow.support.domain.port.outbound.SupportTicketRepository
import java.time.Clock
import java.time.LocalDate
import java.time.ZoneId
import java.util.UUID

class OpenSupportTicketService(
    private val work: SupportUnitOfWork,
    private val access: SupportAccess,
    private val tickets: SupportTicketRepository,
    private val notices: SupportTicketNotices,
    private val clock: Clock,
) : OpenSupportTicketUseCase {
    override fun execute(input: OpenSupportTicketCommand) =
        work.execute {
            val (actor, property) = access.scope(input.accommodationId)
            if (actor.sender.type !in setOf(TicketSenderType.OWNER, TicketSenderType.STAFF)) forbidden()
            val category = TicketCategory.HOTEL.find { it.name == input.category } ?: invalid("Unknown ticket category")
            val party = HandlingParty.firstFor(property.agencyId)
            val prefix = SupportTicketCode.prefix(LocalDate.now(clock.withZone(ZoneId.of(property.timeZone))))
            val code = SupportTicketCode.of(prefix, tickets.nextCodeSequence(property.id, false, prefix))
            val ticket =
                tickets.save(
                    SupportTicket.open(
                        UUID.randomUUID().toString(),
                        code,
                        property.id,
                        actor.sender,
                        category,
                        input.content,
                        party,
                        clock.instant(),
                    ),
                )
            notices.opened(ticket, property)
            access.result(ticket)
        }
}
