package com.diid.stayflow.support.domain.port.outbound

import com.diid.stayflow.support.domain.model.SupportAttachment

interface SupportAttachmentRepository {
    fun list(
        ticketId: String,
        messageId: String?,
    ): List<SupportAttachment>

    fun find(id: String): SupportAttachment?

    fun save(attachment: SupportAttachment): SupportAttachment
}
