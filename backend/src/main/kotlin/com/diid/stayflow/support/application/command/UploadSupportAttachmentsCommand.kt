package com.diid.stayflow.support.application.command

import java.io.InputStream

data class SupportUploadFile(
    val filename: String,
    val contentType: String,
    val input: InputStream,
)

/** A null [accommodationId] addresses an Agency ticket, which belongs to no hotel. */
data class UploadSupportAttachmentsCommand(
    val accommodationId: String?,
    val ticketId: String,
    val messageId: String?,
    val files: List<SupportUploadFile>,
)
