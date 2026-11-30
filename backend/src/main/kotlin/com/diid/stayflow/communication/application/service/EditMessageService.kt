package com.diid.stayflow.communication.application.service

import com.diid.stayflow.communication.application.command.EditMessageCommand
import com.diid.stayflow.communication.application.port.inbound.EditMessageUseCase
import com.diid.stayflow.communication.application.port.outbound.CommunicationAuthorization
import com.diid.stayflow.communication.application.port.outbound.CommunicationProfiles
import com.diid.stayflow.communication.application.port.outbound.CommunicationUnitOfWork
import com.diid.stayflow.communication.application.port.outbound.CommunicationUpdates
import com.diid.stayflow.communication.application.result.MessageResult
import com.diid.stayflow.communication.domain.exception.CommunicationFailureKind
import com.diid.stayflow.communication.domain.exception.communicationRequire
import com.diid.stayflow.communication.domain.model.CommunicationActorKind
import com.diid.stayflow.communication.domain.port.outbound.MessageRepository
import java.time.Clock

class EditMessageService(
    private val messages: MessageRepository,
    private val scoped: ScopedChannelReader,
    private val access: ChannelAccessService,
    private val authorization: CommunicationAuthorization,
    private val work: CommunicationUnitOfWork,
    private val updates: CommunicationUpdates,
    private val boundary: CommunicationBoundary,
    private val clock: Clock,
    private val profiles: CommunicationProfiles,
) : EditMessageUseCase {
    override fun execute(command: EditMessageCommand): MessageResult =
        boundary.execute {
            work.execute {
                val actor = command.actor.toDomainActor()
                access.requireScope(actor, command.accommodationId)
                val channel = scoped.read(command.accommodationId, command.channelId, true)
                access.requireWrite(actor, channel)
                if (actor.kind ==
                    CommunicationActorKind.STAFF
                ) {
                    authorization.requireCapability(actor, channel.accommodationId, "communication.message.edit")
                }
                val message = messages.find(command.messageId)
                communicationRequire(
                    message != null && message.channelId == channel.id,
                    CommunicationFailureKind.NOT_FOUND,
                    "Message was not found",
                )
                messages
                    .save(message!!.edit(actor, command.body, clock.instant()))
                    .result(
                        profiles.senderName(message),
                    ).also { updates.changed(channel.accommodationId, channel.id) }
            }
        }
}
