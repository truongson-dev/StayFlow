package com.diid.stayflow.support.application.service

import com.diid.stayflow.support.application.port.inbound.ListSupportAttachmentsUseCase
import com.diid.stayflow.support.application.port.outbound.SupportUnitOfWork
import com.diid.stayflow.support.application.query.ListSupportAttachmentsQuery
import com.diid.stayflow.support.application.service.mapper.toResult
import com.diid.stayflow.support.domain.exception.missing
import com.diid.stayflow.support.domain.port.outbound.SupportAttachmentRepository

class ListSupportAttachmentsService(
    private val work: SupportUnitOfWork,
    private val access: SupportAccess,
    private val attachments: SupportAttachmentRepository,
) : ListSupportAttachmentsUseCase {
    override fun execute(input: ListSupportAttachmentsQuery) =
        work.execute {
            val (actor, ticket) = access.resolve(input.accommodationId, input.ticketId)
            input.messageId?.let { access.message(actor, ticket, it) }
            attachments.list(ticket.id, input.messageId).map { it.toResult() }
        }
}
