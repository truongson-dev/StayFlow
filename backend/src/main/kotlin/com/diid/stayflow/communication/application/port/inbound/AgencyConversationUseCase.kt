package com.diid.stayflow.communication.application.port.inbound

import com.diid.stayflow.communication.application.command.EditAgencyMessageCommand
import com.diid.stayflow.communication.application.command.SendAgencyMessageCommand
import com.diid.stayflow.communication.application.result.AgencyConversationResult
import com.diid.stayflow.communication.application.result.AgencyMessageResult
import com.diid.stayflow.communication.application.result.MessageMediaResult

interface AgencyConversationUseCase {
    fun read(
        beforeId: String?,
        limit: Int,
    ): AgencyConversationResult

    fun send(command: SendAgencyMessageCommand): AgencyMessageResult

    fun edit(command: EditAgencyMessageCommand): AgencyMessageResult

    fun markRead(messageId: String)

    fun media(
        messageId: String,
        attachmentId: String,
    ): MessageMediaResult
}
