package com.diid.stayflow.support.adapter.inbound.web.mapper

import com.diid.stayflow.support.adapter.inbound.web.response.SupportAttachmentResponse
import com.diid.stayflow.support.application.result.SupportAttachmentResult

class SupportAttachmentWebMapper {
    fun attachment(a: SupportAttachmentResult) =
        SupportAttachmentResponse(a.id, a.ticketId, a.messageId, a.originalFilename, a.contentType, a.sizeBytes, a.createdAt)
}
