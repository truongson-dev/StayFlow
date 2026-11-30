package com.diid.stayflow.communication.application.result

import java.time.Instant

data class AgencyMessageResult(
    val id: String,
    val senderMembershipId: String,
    val senderName: String,
    val body: String?,
    val clientMessageId: String,
    val createdAt: Instant,
    val updatedAt: Instant,
    val attachments: List<MessageAttachmentResult>,
    val mentionedMembershipIds: Set<String>,
)

data class AgencyConversationResult(
    val organizationId: String,
    val currentMembershipId: String,
    val items: List<AgencyMessageResult>,
    val nextBeforeId: String?,
    val unreadCount: Long,
)
