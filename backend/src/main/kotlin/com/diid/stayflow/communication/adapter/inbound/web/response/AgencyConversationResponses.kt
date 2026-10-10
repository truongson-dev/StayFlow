package com.diid.stayflow.communication.adapter.inbound.web.response

import java.time.Instant

data class AgencyMessageResponse(
    val id: String,
    val senderMembershipId: String,
    val senderName: String,
    val body: String?,
    val clientMessageId: String,
    val createdAt: Instant,
    val updatedAt: Instant,
    val attachments: List<MessageAttachmentResponse>,
    val mentionedMembershipIds: Set<String>,
)

data class AgencyConversationResponse(
    val organizationId: String,
    val currentMembershipId: String,
    val items: List<AgencyMessageResponse>,
    val nextBeforeId: String?,
    val unreadCount: Long,
)
