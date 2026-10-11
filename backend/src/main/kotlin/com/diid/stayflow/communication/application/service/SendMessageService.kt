package com.diid.stayflow.communication.application.service

import com.diid.stayflow.communication.application.command.SendMessageCommand
import com.diid.stayflow.communication.application.port.inbound.SendMessageUseCase
import com.diid.stayflow.communication.application.port.outbound.ChatMessageCounter
import com.diid.stayflow.communication.application.port.outbound.CommunicationProfiles
import com.diid.stayflow.communication.application.port.outbound.CommunicationUnitOfWork
import com.diid.stayflow.communication.application.port.outbound.CommunicationUpdates
import com.diid.stayflow.communication.application.port.outbound.MessageMediaStorage
import com.diid.stayflow.communication.application.result.MessageResult
import com.diid.stayflow.communication.domain.exception.CommunicationFailureKind
import com.diid.stayflow.communication.domain.exception.communicationRequire
import com.diid.stayflow.communication.domain.model.CommunicationActorKind
import com.diid.stayflow.communication.domain.model.Message
import com.diid.stayflow.communication.domain.model.MessageAttachment
import com.diid.stayflow.communication.domain.port.outbound.MessageRepository
import com.diid.stayflow.communication.domain.service.MessageMediaPolicy
import java.time.Clock
import java.util.UUID

class SendMessageService(
    private val messages: MessageRepository,
    private val scoped: ScopedChannelReader,
    private val access: ChannelAccessService,
    private val storage: MessageMediaStorage,
    private val work: CommunicationUnitOfWork,
    private val updates: CommunicationUpdates,
    private val boundary: CommunicationBoundary,
    private val clock: Clock,
    private val notifications: ChannelMessageBroadcast,
    private val profiles: CommunicationProfiles,
    private val metrics: ChatMessageCounter = ChatMessageCounter.NONE,
) : SendMessageUseCase {
    override fun execute(command: SendMessageCommand): MessageResult =
        boundary.execute {
            val created = mutableListOf<String>()
            try {
                work.execute {
                    val actor = command.actor.toDomainActor()
                    work.afterRollback { created.forEach { key -> runCatching { storage.remove(key) } } }
                    access.requireScope(actor, command.accommodationId)
                    val channel = scoped.read(command.accommodationId, command.channelId, true)
                    access.requireRead(actor, channel)
                    MessageMediaPolicy.requireCount(command.attachments.size)
                    command.attachments.forEach { MessageMediaPolicy.requireUpload(it.content.size.toLong(), it.mediaType) }
                    val body = command.body?.trim()?.takeIf { it.isNotEmpty() }
                    val payloadHash = MessagePayloadFingerprint.compute(body, command.attachments, storage)
                    val prior = messages.findClientMessage(channel.id, command.clientMessageId)
                    if (prior != null) {
                        communicationRequire(
                            prior.authoredBy(actor) && prior.originalPayloadHash == payloadHash,
                            CommunicationFailureKind.CONFLICT,
                            "Client message ID already belongs to another message",
                            "COMMUNICATION_CLIENT_MESSAGE_ID_REUSED",
                        )
                        return@execute prior.result(profiles.senderName(prior))
                    }
                    access.requireWrite(actor, channel)
                    val now = clock.instant()
                    val attachments =
                        command.attachments.map {
                            val stored = storage.store(it.content, it.mediaType, it.originalFilename)
                            created.add(stored.storageKey)
                            MessageMediaPolicy.requireMedia(stored.sizeBytes, stored.mediaType, it.mediaType)
                            communicationRequire(
                                stored.sizeBytes == it.content.size.toLong(),
                                CommunicationFailureKind.INVALID_INPUT,
                                "Stored media size differs from uploaded content",
                            )
                            MessageAttachment(
                                UUID.randomUUID().toString(),
                                stored.mediaType,
                                it.originalFilename?.take(255),
                                stored.sizeBytes,
                                stored.storageKey,
                                now,
                            )
                        }
                    val message =
                        Message.send(
                            UUID.randomUUID().toString(),
                            channel.accommodationId,
                            channel.id,
                            actor.id.takeIf { actor.kind == CommunicationActorKind.STAFF },
                            actor.id.takeIf { actor.kind == CommunicationActorKind.GUEST },
                            body,
                            command.clientMessageId,
                            now,
                            attachments,
                            payloadHash,
                            senderOwnerId = actor.id.takeIf { actor.kind == CommunicationActorKind.OWNER },
                        )
                    val saved = messages.save(message)
                    metrics.sent(actor.kind == CommunicationActorKind.GUEST)
                    notifications.sent(channel, saved)
                    updates.changed(channel.accommodationId, channel.id)
                    saved.result(profiles.senderName(saved))
                }
            } catch (failure: Exception) {
                created.forEach { key -> runCatching { storage.remove(key) } }
                throw failure
            }
        }
}
