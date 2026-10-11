package com.diid.stayflow.communication.domain.model

import com.diid.stayflow.communication.domain.exception.CommunicationFailureKind
import com.diid.stayflow.communication.domain.exception.communicationRequire
import com.diid.stayflow.communication.domain.service.MessageContentPolicy
import java.time.Instant

/** The organization is the conversation. Authorship is bound to the exact membership, never an email. */
class AgencyMessage(
    val id: String,
    val organizationId: String,
    val senderMembershipId: String,
    val senderName: String,
    val body: String?,
    val clientMessageId: String,
    val originalPayloadHash: String,
    val createdAt: Instant,
    val updatedAt: Instant,
    attachments: List<MessageAttachment> = emptyList(),
    mentionedMembershipIds: Set<String> = emptySet(),
) {
    val attachments: List<MessageAttachment> = java.util.Collections.unmodifiableList(ArrayList(attachments))
    val mentionedMembershipIds: Set<String> = java.util.Collections.unmodifiableSet(HashSet(mentionedMembershipIds))

    init {
        communicationRequire(
            listOf(id, organizationId, senderMembershipId, senderName, originalPayloadHash).all { it.isNotBlank() },
            CommunicationFailureKind.INVALID_INPUT,
            "Message scope and author are required",
        )
        MessageContentPolicy.require(body, attachments, clientMessageId)
        communicationRequire(
            mentionedMembershipIds.size <= 50 && mentionedMembershipIds.none { it.isBlank() },
            CommunicationFailureKind.INVALID_INPUT,
            "At most 50 active members can be mentioned",
        )
    }

    fun edit(
        memberId: String,
        expectedUpdatedAt: Instant,
        text: String?,
        now: Instant,
    ): AgencyMessage {
        communicationRequire(
            memberId == senderMembershipId,
            CommunicationFailureKind.FORBIDDEN,
            "Only the sender can edit message text",
            "COMMUNICATION_EDIT_NOT_SENDER",
        )
        communicationRequire(
            expectedUpdatedAt == updatedAt,
            CommunicationFailureKind.CONFLICT,
            "Message changed; reload before editing",
            "COMMUNICATION_MESSAGE_CHANGED",
        )
        return AgencyMessage(
            id,
            organizationId,
            senderMembershipId,
            senderName,
            text?.trim()?.takeIf { it.isNotEmpty() },
            clientMessageId,
            originalPayloadHash,
            createdAt,
            maxOf(now, updatedAt.plusNanos(1000)),
            attachments,
            mentionedMembershipIds,
        )
    }
}
