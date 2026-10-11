package com.diid.stayflow.communication.adapter.inbound.web.response

import java.time.Instant

data class ChannelResponse(
    val id: String,
    val accommodationId: String,
    val taskId: String?,
    val name: String,
    val description: String?,
    val sortOrder: Int,
    val active: Boolean,
    val voiceOpen: Boolean,
    val createdAt: Instant,
    val updatedAt: Instant,
    /** R6-web-16: every message in the channel (none is ever deleted). */
    val messageCount: Long,
    /** R6-web-16: when the newest message was sent; null while the channel has none. */
    val lastMessageAt: Instant?,
    /** The newest message on `GET .../channels` (null when the channel has none, and on other channel routes). */
    val lastMessage: MessageResponse? = null,
    val checkoutReservationId: String? = null,
)

data class ChannelPageResponse(
    val items: List<ChannelResponse>,
    val nextAfterId: String?,
)

data class MessageAttachmentResponse(
    val id: String,
    val mediaType: String,
    val originalFilename: String?,
    val sizeBytes: Long,
)

data class MessageResponse(
    val id: String,
    val channelId: String,
    val senderStaffId: String?,
    val senderReservationId: String?,
    val body: String?,
    val clientMessageId: String,
    val createdAt: Instant,
    val updatedAt: Instant,
    val attachments: List<MessageAttachmentResponse>,
    val senderName: String?,
    val senderOwnerId: String? = null,
)
