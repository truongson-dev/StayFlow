package com.diid.stayflow.communication.adapter.inbound.web.mapper

import com.diid.stayflow.communication.adapter.inbound.web.response.AgencyConversationResponse
import com.diid.stayflow.communication.adapter.inbound.web.response.AgencyMessageResponse
import com.diid.stayflow.communication.adapter.inbound.web.response.MessageAttachmentResponse
import com.diid.stayflow.communication.application.result.AgencyConversationResult
import com.diid.stayflow.communication.application.result.AgencyMessageResult

object AgencyConversationWebMapper {
    fun response(value: AgencyConversationResult) =
        AgencyConversationResponse(
            value.organizationId,
            value.currentMembershipId,
            value.items.map(::response),
            value.nextBeforeId,
            value.unreadCount,
        )

    fun response(value: AgencyMessageResult) =
        AgencyMessageResponse(
            value.id,
            value.senderMembershipId,
            value.senderName,
            value.body,
            value.clientMessageId,
            value.createdAt,
            value.updatedAt,
            value.attachments.map {
                MessageAttachmentResponse(it.id, it.mediaType, it.originalFilename, it.sizeBytes)
            },
            value.mentionedMembershipIds,
        )
}
