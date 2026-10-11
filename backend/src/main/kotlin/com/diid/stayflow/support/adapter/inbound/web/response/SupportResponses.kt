package com.diid.stayflow.support.adapter.inbound.web.response

import java.time.Instant

data class SupportTicketResponse(
    val id: String,
    /** Readable `TK<YY>-<NNNN>`, numbered per hotel (or per Agency for its own tickets) and year; unique only in that scope. */
    val code: String,
    val accommodationId: String?,
    val agencyId: String?,
    val senderType: String,
    val senderId: String,
    val category: String,
    val content: String,
    val status: String,
    val handlingParty: String,
    val createdAt: Instant,
    val updatedAt: Instant,
    /** Display name of whoever opened the ticket; null when unknown (the role still says who it was). */
    val senderName: String?,
    /** Current contact of the original sender; absent when no profile/contact is available. */
    val senderEmail: String? = null,
    val senderPhone: String? = null,
)

data class SupportMessageResponse(
    val id: String,
    val ticketId: String,
    val senderType: String,
    val senderId: String,
    val content: String,
    val createdAt: Instant,
    /** Display name of the message author; null when unknown. */
    val senderName: String?,
    val internal: Boolean = false,
)

data class SupportOpenCountResponse(
    val count: Long,
)

data class SupportPageResponse<T>(
    val items: List<T>,
    val page: Int,
    val size: Int,
    val hasNext: Boolean,
)
