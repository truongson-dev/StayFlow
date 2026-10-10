package com.diid.stayflow.support.application.port.inbound

import com.diid.stayflow.support.application.query.DownloadSupportAttachmentQuery
import com.diid.stayflow.support.application.result.SupportAttachmentDownload

interface DownloadSupportAttachmentUseCase {
    fun execute(input: DownloadSupportAttachmentQuery): SupportAttachmentDownload
}
