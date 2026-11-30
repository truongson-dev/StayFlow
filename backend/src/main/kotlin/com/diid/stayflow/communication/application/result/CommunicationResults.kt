package com.diid.stayflow.communication.application.result

import java.io.InputStream
import java.time.Instant

data class ChannelResult(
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
    /** The newest message, on the channel list only, so a row previews the conversation. */
    val lastMessage: MessageResult? = null,
    val checkoutReservationId: String? = null,
)

data class ChannelPageResult(
    val items: List<ChannelResult>,
    val nextAfterId: String?,
)

data class MessageAttachmentResult(
    val id: String,
    val mediaType: String,
    val originalFilename: String?,
    val sizeBytes: Long,
)

data class MessageResult(
    val id: String,
    val channelId: String,
    val senderStaffId: String?,
    val senderReservationId: String?,
    val body: String?,
    val clientMessageId: String,
    val createdAt: Instant,
    val updatedAt: Instant,
    val attachments: List<MessageAttachmentResult>,
    val senderName: String?,
    val senderOwnerId: String? = null,
)

data class MessageMediaResult(
    /** Opens the stored bytes anew on each call, so one download can be served as several byte ranges. */
    val content: () -> InputStream,
    val mediaType: String,
    val sizeBytes: Long,
    val originalFilename: String?,
)

enum class CommunicationOperationFailureKind {
    INVALID_INPUT,
    PAYLOAD_TOO_LARGE,
    UNAUTHENTICATED,
    FORBIDDEN,
    NOT_FOUND,
    CONFLICT,
    UNAVAILABLE,
}

class CommunicationOperationException(
    val code: String,
    val kind: CommunicationOperationFailureKind,
    message: String,
    val params: Map<String, Any> = emptyMap(),
) : RuntimeException(message)
