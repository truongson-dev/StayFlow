package com.diid.stayflow.support.application.result

import java.io.InputStream
import java.time.Instant

data class SupportAttachmentResult(
    val id: String,
    val ticketId: String,
    val messageId: String?,
    val originalFilename: String,
    val contentType: String,
    val sizeBytes: Long,
    val createdAt: Instant,
)

data class SupportAttachmentDownload(
    val attachment: SupportAttachmentResult,
    val input: InputStream,
)
