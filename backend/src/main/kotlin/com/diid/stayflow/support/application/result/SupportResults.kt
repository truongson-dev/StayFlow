package com.diid.stayflow.support.application.result

import java.time.Instant

data class SupportTicketResult(
    val id: String,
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
    /** R7-20: who opened the ticket by name; null when the account keeps none or is gone. */
    val senderName: String? = null,
    /** Current contact of the original sender; absent when no profile/contact is available. */
    val senderEmail: String? = null,
    val senderPhone: String? = null,
)

data class SupportOpenCountResult(
    val count: Long,
)

data class SupportMessageResult(
    val id: String,
    val ticketId: String,
    val senderType: String,
    val senderId: String,
    val content: String,
    val createdAt: Instant,
    /** R7-20: who wrote the message by name; null when the account keeps none or is gone. */
    val senderName: String? = null,
    val internal: Boolean = false,
)

data class SupportPage<T>(
    val items: List<T>,
    val page: Int,
    val size: Int,
    val hasNext: Boolean,
)
