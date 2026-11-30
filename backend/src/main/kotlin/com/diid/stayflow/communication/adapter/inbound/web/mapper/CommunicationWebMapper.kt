package com.diid.stayflow.communication.adapter.inbound.web.mapper

import com.diid.stayflow.communication.adapter.inbound.web.response.ChannelPageResponse
import com.diid.stayflow.communication.adapter.inbound.web.response.ChannelResponse
import com.diid.stayflow.communication.adapter.inbound.web.response.MessageAttachmentResponse
import com.diid.stayflow.communication.adapter.inbound.web.response.MessageResponse
import com.diid.stayflow.communication.application.result.ChannelPageResult
import com.diid.stayflow.communication.application.result.ChannelResult
import com.diid.stayflow.communication.application.result.MessageResult
import org.springframework.stereotype.Component

@Component
class CommunicationWebMapper {
    fun response(value: ChannelPageResult): ChannelPageResponse =
        ChannelPageResponse(value.items.map { channel -> response(channel) }, value.nextAfterId)

    fun response(value: ChannelResult): ChannelResponse =
        ChannelResponse(
            value.id,
            value.accommodationId,
            value.taskId,
            value.name,
            value.description,
            value.sortOrder,
            value.active,
            value.voiceOpen,
            value.createdAt,
            value.updatedAt,
            value.messageCount,
            value.lastMessageAt,
            value.lastMessage?.let(::response),
            value.checkoutReservationId,
        )

    fun response(value: MessageResult): MessageResponse =
        MessageResponse(
            value.id,
            value.channelId,
            value.senderStaffId,
            value.senderReservationId,
            value.body,
            value.clientMessageId,
            value.createdAt,
            value.updatedAt,
            value.attachments
                .map {
                    MessageAttachmentResponse(it.id, it.mediaType, it.originalFilename, it.sizeBytes)
                },
            value.senderName,
            value.senderOwnerId,
        )
}
