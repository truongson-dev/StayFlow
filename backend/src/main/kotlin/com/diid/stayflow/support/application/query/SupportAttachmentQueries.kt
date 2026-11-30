package com.diid.stayflow.support.application.query

/** A null [accommodationId] addresses an Agency ticket, which belongs to no hotel. */
data class ListSupportAttachmentsQuery(
    val accommodationId: String?,
    val ticketId: String,
    val messageId: String? = null,
)

/** A null [accommodationId] addresses an Agency ticket, which belongs to no hotel. */
data class DownloadSupportAttachmentQuery(
    val accommodationId: String?,
    val ticketId: String,
    val attachmentId: String,
)
