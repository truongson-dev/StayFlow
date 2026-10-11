package com.diid.stayflow.support.application.port.inbound

import com.diid.stayflow.support.application.query.ListSupportAttachmentsQuery
import com.diid.stayflow.support.application.result.SupportAttachmentResult

interface ListSupportAttachmentsUseCase {
    fun execute(input: ListSupportAttachmentsQuery): List<SupportAttachmentResult>
}
