package com.diid.stayflow.communication.domain.model

import com.diid.stayflow.communication.domain.exception.CommunicationFailureKind
import com.diid.stayflow.communication.domain.exception.communicationRequire
import com.diid.stayflow.communication.domain.service.MessageContentPolicy
import com.diid.stayflow.communication.domain.service.MessageMediaPolicy
import java.time.Instant

data class MessageAttachment(
    val id: String,
    val mediaType: String,
    val originalFilename: String?,
    val sizeBytes: Long,
    val storageKey: String,
    val createdAt: Instant,
) {
    init {
        MessageMediaPolicy.requireMedia(sizeBytes, mediaType)
        communicationRequire(
            id.isNotBlank() && storageKey.isNotBlank() && mediaType.isNotBlank() && sizeBytes > 0,
            CommunicationFailureKind.INVALID_INPUT,
            "Attachment requires an ID, media type, storage key and positive size",
        )
    }
}

class Message private constructor(
    val id: String,
    val accommodationId: String,
    val channelId: String,
    val senderStaffId: String?,
    val senderReservationId: String?,
    val body: String?,
    val clientMessageId: String,
    val createdAt: Instant,
    val updatedAt: Instant,
    attachments: List<MessageAttachment>,
    val originalPayloadHash: String,
    val senderOwnerId: String? = null,
) {
    val attachments: List<MessageAttachment> = java.util.Collections.unmodifiableList(ArrayList(attachments))

    init {
        communicationRequire(
            listOf(id, accommodationId, channelId).all {
                it.isNotBlank()
            },
            CommunicationFailureKind.INVALID_INPUT,
            "Message identity and scope are required",
        )
        communicationRequire(
            listOfNotNull(senderStaffId, senderReservationId, senderOwnerId).size == 1,
            CommunicationFailureKind.INVALID_INPUT,
            "Exactly one sender is required",
        )
        MessageContentPolicy.require(body, this.attachments, clientMessageId)
    }

    fun authoredBy(actor: CommunicationActor) =
        when (actor.kind) {
            CommunicationActorKind.STAFF -> senderStaffId == actor.id
            CommunicationActorKind.GUEST -> senderReservationId == actor.id
            CommunicationActorKind.OWNER -> senderOwnerId == actor.id
        }

    fun edit(
        actor: CommunicationActor,
        text: String?,
        now: Instant,
    ): Message {
        communicationRequire(
            authoredBy(actor),
            CommunicationFailureKind.FORBIDDEN,
            "Only the sender can edit message text",
            "COMMUNICATION_EDIT_NOT_SENDER",
        )
        return Message(
            id,
            accommodationId,
            channelId,
            senderStaffId,
            senderReservationId,
            text?.trim()?.takeIf { it.isNotEmpty() },
            clientMessageId,
            createdAt,
            now,
            attachments,
            originalPayloadHash,
            senderOwnerId,
        )
    }

    override fun equals(other: Any?): Boolean =
        other is Message &&
            id == other.id && accommodationId == other.accommodationId && channelId == other.channelId &&
            senderStaffId == other.senderStaffId && senderReservationId == other.senderReservationId && body == other.body &&
            clientMessageId == other.clientMessageId && createdAt == other.createdAt && updatedAt == other.updatedAt &&
            attachments == other.attachments && originalPayloadHash == other.originalPayloadHash && senderOwnerId == other.senderOwnerId

    override fun hashCode(): Int =
        java.util.Objects.hash(
            id,
            accommodationId,
            channelId,
            senderStaffId,
            senderReservationId,
            body,
            clientMessageId,
            createdAt,
            updatedAt,
            attachments,
            originalPayloadHash,
            senderOwnerId,
        )

    companion object {
        fun send(
            id: String,
            accommodationId: String,
            channelId: String,
            senderStaffId: String?,
            senderReservationId: String?,
            body: String?,
            clientMessageId: String,
            now: Instant,
            attachments: List<MessageAttachment>,
            originalPayloadHash: String,
            senderOwnerId: String? = null,
        ): Message =
            Message(
                id,
                accommodationId,
                channelId,
                senderStaffId,
                senderReservationId,
                body?.trim()?.takeIf { it.isNotEmpty() },
                clientMessageId,
                now,
                now,
                attachments,
                originalPayloadHash,
                senderOwnerId,
            )

        internal fun rehydrate(
            id: String,
            accommodationId: String,
            channelId: String,
            senderStaffId: String?,
            senderReservationId: String?,
            body: String?,
            clientMessageId: String,
            createdAt: Instant,
            updatedAt: Instant,
            attachments: List<MessageAttachment>,
            originalPayloadHash: String,
            senderOwnerId: String? = null,
        ): Message =
            Message(
                id,
                accommodationId,
                channelId,
                senderStaffId,
                senderReservationId,
                body,
                clientMessageId,
                createdAt,
                updatedAt,
                attachments,
                originalPayloadHash,
                senderOwnerId,
            )
    }
}
