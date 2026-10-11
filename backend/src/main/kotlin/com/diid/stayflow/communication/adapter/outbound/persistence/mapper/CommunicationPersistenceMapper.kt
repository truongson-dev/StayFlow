package com.diid.stayflow.communication.adapter.outbound.persistence.mapper

import com.diid.stayflow.communication.adapter.outbound.persistence.entity.CommunicationChannelJpaEntity
import com.diid.stayflow.communication.adapter.outbound.persistence.entity.CommunicationMessageAttachmentJpaEntity
import com.diid.stayflow.communication.adapter.outbound.persistence.entity.CommunicationMessageJpaEntity
import com.diid.stayflow.communication.domain.model.Channel
import com.diid.stayflow.communication.domain.model.Message
import com.diid.stayflow.communication.domain.model.MessageAttachment

class CommunicationPersistenceMapper {
    fun toDomain(row: CommunicationChannelJpaEntity) =
        Channel.rehydrate(
            row.id,
            row.accommodationId,
            row.taskId,
            row.name,
            row.description,
            row.sortOrder,
            row.active,
            row.voiceOpen,
            row.createdByStaffId,
            row.createdAt,
            row.updatedAt,
            row.checkoutReservationId,
        )

    fun toEntity(channel: Channel) =
        CommunicationChannelJpaEntity(
            channel.id,
            channel.accommodationId,
            channel.taskId,
            channel.name,
            channel.description,
            channel.sortOrder,
            channel.active,
            channel.voiceOpen,
            channel.createdByStaffId,
            channel.createdAt,
            channel.updatedAt,
            channel.checkoutReservationId,
        )

    fun toDomain(
        row: CommunicationMessageJpaEntity,
        attachments: List<CommunicationMessageAttachmentJpaEntity>,
    ) = Message
        .rehydrate(
            row.id,
            row.accommodationId,
            row.channelId,
            row.senderStaffId,
            row.senderReservationId,
            row.body,
            row.clientMessageId,
            row.createdAt,
            row.updatedAt,
            attachments
                .map {
                    MessageAttachment(it.id, it.mediaType, it.originalFilename, it.sizeBytes, it.storageKey, it.createdAt)
                },
            row.originalPayloadHash,
            row.senderOwnerId,
        )

    fun toEntity(message: Message) =
        CommunicationMessageJpaEntity(
            message.id,
            message.accommodationId,
            message.channelId,
            message.senderStaffId,
            message.senderReservationId,
            message.body,
            message.clientMessageId,
            message.createdAt,
            message.updatedAt,
            message.originalPayloadHash,
            message.senderOwnerId,
        )

    fun toEntity(
        messageId: String,
        attachment: MessageAttachment,
    ) = CommunicationMessageAttachmentJpaEntity(
        attachment.id,
        messageId,
        attachment.mediaType,
        attachment.originalFilename,
        attachment.sizeBytes,
        attachment.storageKey,
        attachment.createdAt,
    )
}
