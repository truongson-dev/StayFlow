package com.diid.stayflow.support.application.service

import com.diid.stayflow.support.application.port.inbound.DownloadSupportAttachmentUseCase
import com.diid.stayflow.support.application.port.outbound.SupportMediaStorage
import com.diid.stayflow.support.application.port.outbound.SupportUnitOfWork
import com.diid.stayflow.support.application.query.DownloadSupportAttachmentQuery
import com.diid.stayflow.support.application.result.SupportAttachmentDownload
import com.diid.stayflow.support.application.service.mapper.toResult
import com.diid.stayflow.support.domain.exception.missing
import com.diid.stayflow.support.domain.port.outbound.SupportAttachmentRepository

class DownloadSupportAttachmentService(
    private val work: SupportUnitOfWork,
    private val access: SupportAccess,
    private val attachments: SupportAttachmentRepository,
    private val media: SupportMediaStorage,
) : DownloadSupportAttachmentUseCase {
    override fun execute(input: DownloadSupportAttachmentQuery) =
        work.execute {
            val (actor, ticket) = access.resolve(input.accommodationId, input.ticketId)
            val attachment = attachments.find(input.attachmentId) ?: missing()
            if (attachment.ticketId != input.ticketId) missing()
            attachment.messageId?.let { access.message(actor, ticket, it) }
            SupportAttachmentDownload(attachment.toResult(), media.open(attachment.storageKey))
        }
}
