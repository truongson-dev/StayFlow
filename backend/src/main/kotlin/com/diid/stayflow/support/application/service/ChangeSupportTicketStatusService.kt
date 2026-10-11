package com.diid.stayflow.support.application.service

import com.diid.stayflow.support.application.command.ChangeSupportTicketStatusCommand
import com.diid.stayflow.support.application.port.inbound.ChangeSupportTicketStatusUseCase
import com.diid.stayflow.support.application.port.outbound.SupportCapability
import com.diid.stayflow.support.application.port.outbound.SupportUnitOfWork
import com.diid.stayflow.support.domain.exception.invalid
import com.diid.stayflow.support.domain.port.outbound.SupportTicketRepository
import java.time.Clock
import java.util.UUID

class ChangeSupportTicketStatusService(
    private val work: SupportUnitOfWork,
    private val access: SupportAccess,
    private val tickets: SupportTicketRepository,
    private val notices: SupportTicketNotices,
    private val clock: Clock,
) : ChangeSupportTicketStatusUseCase {
    override fun execute(input: ChangeSupportTicketStatusCommand) =
        work.execute {
            val (actor, ticket) = access.resolve(input.accommodationId, input.ticketId)
            access.handler(actor, ticket, SupportCapability.STATUS)
            val updated =
                when (input.status) {
                    "ACCEPTED" -> ticket.accept(clock.instant())
                    "COMPLETED" -> ticket.complete(clock.instant())
                    else -> invalid("Status must be ACCEPTED or COMPLETED")
                }
            val saved = tickets.save(updated)
            val hotelId = saved.accommodationId
            if (saved.raisedByAgency) {
                notices.agencyTicketStatusChanged(saved)
            } else if (hotelId != null) {
                notices.hotelTicketStatusChanged(saved, access.accommodation(hotelId))
            }
            access.result(saved)
        }
}
