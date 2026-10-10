package com.diid.stayflow.support.application.service

import com.diid.stayflow.support.application.command.OpenAgencyTicketCommand
import com.diid.stayflow.support.application.port.inbound.OpenAgencyTicketUseCase
import com.diid.stayflow.support.application.port.outbound.SupportAgencies
import com.diid.stayflow.support.application.port.outbound.SupportUnitOfWork
import com.diid.stayflow.support.domain.exception.invalid
import com.diid.stayflow.support.domain.model.SupportTicket
import com.diid.stayflow.support.domain.model.SupportTicketCode
import com.diid.stayflow.support.domain.model.TicketCategory
import com.diid.stayflow.support.domain.port.outbound.SupportTicketRepository
import java.time.Clock
import java.time.LocalDate
import java.time.ZoneId
import java.util.UUID

/** An Agency raises a ticket about itself; every active Admin hears about it in the console, in the same transaction. */
class OpenAgencyTicketService(
    private val work: SupportUnitOfWork,
    private val access: SupportAccess,
    private val tickets: SupportTicketRepository,
    private val agencies: SupportAgencies,
    private val notices: SupportTicketNotices,
    private val clock: Clock,
) : OpenAgencyTicketUseCase {
    override fun execute(input: OpenAgencyTicketCommand) =
        work.execute {
            val actor = access.agency()
            val agencyId = requireNotNull(actor.agencyOrganizationId)
            val category = TicketCategory.AGENCY.find { it.name == input.category } ?: invalid("Unknown ticket category")
            // Numbered within the Agency's own tickets; an Agency has no hotel zone, so StayFlow's Vietnam calendar dates it.
            val prefix = SupportTicketCode.prefix(LocalDate.now(clock.withZone(AGENCY_ZONE)))
            val ticket =
                tickets.save(
                    SupportTicket.openByAgency(
                        UUID.randomUUID().toString(),
                        SupportTicketCode.of(prefix, tickets.nextCodeSequence(agencyId, true, prefix)),
                        agencyId,
                        category,
                        input.content,
                        clock.instant(),
                        actor.sender.id,
                    ),
                )
            notices.agencyTicketOpened(ticket, agencies.names(setOf(agencyId))[agencyId] ?: agencyId)
            access.result(ticket)
        }

    private companion object {
        val AGENCY_ZONE = ZoneId.of("Asia/Ho_Chi_Minh")
    }
}
