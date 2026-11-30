package com.diid.stayflow.communication.domain.service

import com.diid.stayflow.communication.domain.exception.CommunicationFailureKind
import com.diid.stayflow.communication.domain.exception.communicationRequire
import com.diid.stayflow.communication.domain.model.MessageAttachment

/** Shared text/media rules for hotel and Agency conversations; identity and scope remain separate. */
object MessageContentPolicy {
    fun require(
        body: String?,
        attachments: List<MessageAttachment>,
        clientMessageId: String,
    ) {
        communicationRequire(
            attachments.map { it.id }.distinct().size == attachments.size,
            CommunicationFailureKind.INVALID_INPUT,
            "Attachment IDs must be unique",
        )
        communicationRequire(
            !body.isNullOrBlank() || attachments.isNotEmpty(),
            CommunicationFailureKind.INVALID_INPUT,
            "A message requires text or media",
            "COMMUNICATION_MESSAGE_EMPTY",
        )
        communicationRequire(
            body == null || body.length <= 10000,
            CommunicationFailureKind.INVALID_INPUT,
            "Message text exceeds 10000 characters",
            "COMMUNICATION_MESSAGE_TOO_LONG",
            mapOf("max" to 10000),
        )
        communicationRequire(
            clientMessageId.isNotBlank() && clientMessageId.length <= 200,
            CommunicationFailureKind.INVALID_INPUT,
            "Client message ID is required and limited to 200 characters",
        )
        MessageMediaPolicy.requireCount(attachments.size)
    }
}
