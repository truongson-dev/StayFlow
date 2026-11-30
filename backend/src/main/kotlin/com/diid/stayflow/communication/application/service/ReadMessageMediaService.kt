package com.diid.stayflow.communication.application.service

import com.diid.stayflow.communication.application.port.inbound.ReadMessageMediaUseCase
import com.diid.stayflow.communication.application.port.outbound.CommunicationUnitOfWork
import com.diid.stayflow.communication.application.port.outbound.MessageMediaStorage
import com.diid.stayflow.communication.application.query.ReadMessageMediaQuery
import com.diid.stayflow.communication.application.result.MessageMediaResult
import com.diid.stayflow.communication.domain.exception.CommunicationFailure
import com.diid.stayflow.communication.domain.exception.CommunicationFailureKind
import com.diid.stayflow.communication.domain.exception.communicationRequire
import com.diid.stayflow.communication.domain.port.outbound.MessageRepository

class ReadMessageMediaService(
    private val messages: MessageRepository,
    private val scoped: ScopedChannelReader,
    private val access: ChannelAccessService,
    private val storage: MessageMediaStorage,
    private val work: CommunicationUnitOfWork,
    private val boundary: CommunicationBoundary,
) : ReadMessageMediaUseCase {
    override fun execute(query: ReadMessageMediaQuery): MessageMediaResult =
        boundary.execute {
            work.execute {
                val actor = query.actor.toDomainActor()
                access.requireRead(actor, scoped.read(query.accommodationId, query.channelId))
                val message = messages.find(query.messageId)
                communicationRequire(
                    message != null && message.channelId == query.channelId,
                    CommunicationFailureKind.NOT_FOUND,
                    "Message was not found",
                )
                val attachment =
                    message!!.attachments.find { it.id == query.attachmentId }
                        ?: throw CommunicationFailure(
                            "COMMUNICATION_NOT_FOUND",
                            CommunicationFailureKind.NOT_FOUND,
                            "Attachment was not found",
                        )
                storage.download(attachment)
            }
        }
}
