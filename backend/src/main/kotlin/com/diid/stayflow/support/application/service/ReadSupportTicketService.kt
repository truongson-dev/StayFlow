package com.diid.stayflow.support.application.service

import com.diid.stayflow.support.application.port.inbound.ReadSupportTicketUseCase
import com.diid.stayflow.support.application.port.outbound.SupportUnitOfWork
import com.diid.stayflow.support.application.query.ReadSupportTicketQuery
import com.diid.stayflow.support.domain.port.outbound.SupportTicketRepository
import java.time.Clock
import java.util.UUID

class ReadSupportTicketService(
    private val work: SupportUnitOfWork,
    private val access: SupportAccess,
    private val tickets: SupportTicketRepository,
    private val clock: Clock,
) : ReadSupportTicketUseCase {
    override fun execute(input: ReadSupportTicketQuery) =
        work.execute {
            access.result(access.resolve(input.accommodationId, input.ticketId).second)
        }
}
