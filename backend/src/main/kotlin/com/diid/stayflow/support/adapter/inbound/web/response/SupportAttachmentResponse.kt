package com.diid.stayflow.support.adapter.inbound.web.response

import java.time.Instant

data class SupportAttachmentResponse(
    val id: String,
    val ticketId: String,
    val messageId: String?,
    val originalFilename: String,
    val contentType: String,
    val sizeBytes: Long,
    val createdAt: Instant,
)
