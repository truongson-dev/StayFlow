package com.diid.stayflow.communication.application.service

import com.diid.stayflow.communication.application.port.outbound.ChannelMessageMetric
import com.diid.stayflow.communication.application.port.outbound.ChannelMessageMetrics
import com.diid.stayflow.communication.application.port.outbound.CommunicationProfiles
import com.diid.stayflow.communication.application.port.outbound.MessageMediaStorage
import com.diid.stayflow.communication.application.result.ChannelResult
import com.diid.stayflow.communication.application.result.MessageAttachmentResult
import com.diid.stayflow.communication.application.result.MessageMediaResult
import com.diid.stayflow.communication.application.result.MessageResult
import com.diid.stayflow.communication.domain.exception.CommunicationFailureKind
import com.diid.stayflow.communication.domain.exception.communicationRequire
import com.diid.stayflow.communication.domain.model.Channel
import com.diid.stayflow.communication.domain.model.Message
import com.diid.stayflow.communication.domain.model.MessageAttachment

internal fun Channel.result(metric: ChannelMessageMetric) =
    ChannelResult(
        id,
        accommodationId,
        taskId,
        name,
        description,
        sortOrder,
        active,
        voiceOpen,
        createdAt,
        updatedAt,
        metric.messageCount,
        metric.lastMessageAt,
        checkoutReservationId = checkoutReservationId,
    )

internal fun Channel.result(metrics: ChannelMessageMetrics) =
    result(metrics.of(accommodationId, listOf(id))[id] ?: ChannelMessageMetric.NONE)

internal fun Message.result(senderName: String?) =
    MessageResult(
        id,
        channelId,
        senderStaffId,
        senderReservationId,
        body,
        clientMessageId,
        createdAt,
        updatedAt,
        attachments
            .sortedBy {
                it.id
            }.map { MessageAttachmentResult(it.id, it.mediaType, it.originalFilename, it.sizeBytes) },
        senderName,
        senderOwnerId,
    )

internal fun CommunicationProfiles.senderName(message: Message): String? =
    message.senderOwnerId?.let { readOwner(it)?.name }
        ?: message.senderStaffId?.let { read(message.accommodationId, it)?.name }

/** A missing file fails here, before any response starts; the bytes then reopen for each requested range. */
internal fun MessageMediaStorage.download(attachment: MessageAttachment): MessageMediaResult {
    communicationRequire(
        exists(attachment.storageKey),
        CommunicationFailureKind.UNAVAILABLE,
        "Media is unavailable",
        "COMMUNICATION_MEDIA_UNAVAILABLE",
    )
    return MessageMediaResult(
        { read(attachment.storageKey) },
        attachment.mediaType,
        attachment.sizeBytes,
        attachment.originalFilename,
    )
}
