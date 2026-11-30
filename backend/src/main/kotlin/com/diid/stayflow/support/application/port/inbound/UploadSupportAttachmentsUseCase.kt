package com.diid.stayflow.support.application.port.inbound

import com.diid.stayflow.support.application.command.UploadSupportAttachmentsCommand
import com.diid.stayflow.support.application.result.SupportAttachmentResult

interface UploadSupportAttachmentsUseCase {
    fun execute(input: UploadSupportAttachmentsCommand): List<SupportAttachmentResult>
}
