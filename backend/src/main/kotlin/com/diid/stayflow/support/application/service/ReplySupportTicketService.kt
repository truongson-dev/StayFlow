package com.diid.stayflow.support.application.service

import com.diid.stayflow.support.application.command.ReplySupportTicketCommand
import com.diid.stayflow.support.application.port.inbound.ReplySupportTicketUseCase
import com.diid.stayflow.support.application.port.outbound.SupportCapability
import com.diid.stayflow.support.application.port.outbound.SupportUnitOfWork
import com.diid.stayflow.support.domain.model.SupportTicketMessage
import com.diid.stayflow.support.domain.port.outbound.SupportTicketRepository
import java.time.Clock
import java.util.UUID

class ReplySupportTicketService(
    private val work: SupportUnitOfWork,
    private val access: SupportAccess,
    private val tickets: SupportTicketRepository,
    private val notices: SupportTicketNotices,
    private val clock: Clock,
) : ReplySupportTicketUseCase {
    override fun execute(input: ReplySupportTicketCommand) =
        work.execute {
            val (actor, ticket) = access.resolve(input.accommodationId, input.ticketId)
            val requester = ticket.isRequesterSide(actor.sender, actor.agencyOrganizationId)
            val visibility = access.messageVisibility(actor, input.internal)
            if (input.internal) {
                access.permission(actor, SupportCapability.REPLY)
            } else if (!requester) {
                access.handler(actor, ticket)
            }
            val message =
                tickets.append(
                    SupportTicketMessage(
                        UUID.randomUUID().toString(),
                        ticket.id,
                        actor.sender,
                        input.content.trim(),
                        clock.instant(),
                        visibility,
                    ),
                )
            // Internal notes stay inside the handling side. A public message is reported to the side it is waiting on:
            // the Agency hears Admin on its own ticket, whoever handles a hotel ticket hears the hotel, and the hotel's
            // Owner hears the handler.
            val hotelId = ticket.accommodationId
            when {
                input.internal -> {
                    Unit
                }

                ticket.raisedByAgency && !requester -> {
                    notices.adminReplied(ticket, message)
                }

                hotelId != null && requester -> {
                    notices.hotelReplied(ticket, access.accommodation(hotelId), message)
                }

                hotelId != null -> {
                    notices.handlerReplied(ticket, access.accommodation(hotelId), message)
                }
            }
            access.results(ticket, listOf(message)).single()
        }
}
