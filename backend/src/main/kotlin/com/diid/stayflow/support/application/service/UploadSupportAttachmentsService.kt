package com.diid.stayflow.support.application.service

import com.diid.stayflow.support.application.command.UploadSupportAttachmentsCommand
import com.diid.stayflow.support.application.port.inbound.UploadSupportAttachmentsUseCase
import com.diid.stayflow.support.application.port.outbound.SupportCapability
import com.diid.stayflow.support.application.port.outbound.SupportMediaStorage
import com.diid.stayflow.support.application.port.outbound.SupportUnitOfWork
import com.diid.stayflow.support.application.service.mapper.toResult
import com.diid.stayflow.support.domain.exception.forbidden
import com.diid.stayflow.support.domain.exception.invalid
import com.diid.stayflow.support.domain.exception.missing
import com.diid.stayflow.support.domain.model.SupportAttachment
import com.diid.stayflow.support.domain.port.outbound.SupportAttachmentRepository
import com.diid.stayflow.support.domain.service.SupportMediaPolicy
import java.time.Clock
import java.util.UUID

class UploadSupportAttachmentsService(
    private val work: SupportUnitOfWork,
    private val access: SupportAccess,
    private val attachments: SupportAttachmentRepository,
    private val media: SupportMediaStorage,
    private val clock: Clock,
) : UploadSupportAttachmentsUseCase {
    override fun execute(input: UploadSupportAttachmentsCommand) =
        work.execute {
            val (actor, ticket) = access.resolve(input.accommodationId, input.ticketId)
            val message = input.messageId?.let { access.message(actor, ticket, it) }
            val sender =
                if (input.messageId == null) {
                    ticket.sender
                } else {
                    (message ?: missing()).sender
                }
            if (actor.sender != sender) forbidden()
            if (message?.visibility?.internal == true) {
                access.permission(actor, SupportCapability.REPLY)
            } else if (!ticket.isRequesterSide(actor.sender, actor.agencyOrganizationId)) {
                access.handler(actor, ticket)
            }
            SupportMediaPolicy.count(attachments.list(ticket.id, input.messageId).size, input.files.size)
            input.files.map { file ->
                val type = SupportMediaPolicy.type(file.contentType)
                val filename =
                    file.filename
                        .substringAfterLast('/')
                        .substringAfterLast('\\')
                        .filter { !it.isISOControl() }
                        .take(255)
                if (filename.isBlank()) invalid("A filename is required")
                val stored = media.store(file.input, type)
                work.afterRollback { media.delete(stored.storageKey) }
                attachments
                    .save(
                        SupportAttachment(
                            UUID.randomUUID().toString(),
                            ticket.id,
                            input.messageId,
                            stored.storageKey,
                            filename,
                            type,
                            stored.sizeBytes,
                            clock.instant(),
                        ),
                    ).toResult()
            }
        }
}
