package com.diid.stayflow.communication.application.service

import com.diid.stayflow.communication.application.command.EditAgencyMessageCommand
import com.diid.stayflow.communication.application.command.SendAgencyMessageCommand
import com.diid.stayflow.communication.application.port.inbound.AgencyConversationUseCase
import com.diid.stayflow.communication.application.port.outbound.AgencyConversationAccess
import com.diid.stayflow.communication.application.port.outbound.CommunicationUnitOfWork
import com.diid.stayflow.communication.application.port.outbound.CommunicationUpdates
import com.diid.stayflow.communication.application.port.outbound.MessageMediaStorage
import com.diid.stayflow.communication.application.result.AgencyConversationResult
import com.diid.stayflow.communication.application.result.AgencyMessageResult
import com.diid.stayflow.communication.application.result.MessageAttachmentResult
import com.diid.stayflow.communication.application.result.MessageMediaResult
import com.diid.stayflow.communication.domain.exception.CommunicationFailure
import com.diid.stayflow.communication.domain.exception.CommunicationFailureKind
import com.diid.stayflow.communication.domain.exception.communicationRequire
import com.diid.stayflow.communication.domain.model.AgencyMessage
import com.diid.stayflow.communication.domain.model.MessageAttachment
import com.diid.stayflow.communication.domain.port.outbound.AgencyConversationRepository
import com.diid.stayflow.communication.domain.service.MessageMediaPolicy
import java.time.Clock
import java.time.temporal.ChronoUnit
import java.util.UUID

class AgencyConversationService(
    private val access: AgencyConversationAccess,
    private val messages: AgencyConversationRepository,
    private val storage: MessageMediaStorage,
    private val work: CommunicationUnitOfWork,
    private val boundary: CommunicationBoundary,
    private val clock: Clock,
    private val updates: CommunicationUpdates,
) : AgencyConversationUseCase {
    override fun read(
        beforeId: String?,
        limit: Int,
    ): AgencyConversationResult =
        boundary.execute {
            work.execute {
                val member = access.current(false)
                communicationRequire(limit in 1..100, CommunicationFailureKind.INVALID_INPUT, "Limit must be between 1 and 100")
                if (beforeId != null) requireMessage(member.organizationId, beforeId)
                val page = messages.messages(member.organizationId, beforeId, limit + 1)
                val selected = page.take(limit)
                AgencyConversationResult(
                    member.organizationId,
                    member.membershipId,
                    selected.reversed().map { it.result() },
                    selected.lastOrNull()?.id?.takeIf { page.size > limit },
                    messages.unread(member.organizationId, member.membershipId),
                )
            }
        }

    override fun send(command: SendAgencyMessageCommand): AgencyMessageResult =
        boundary.execute {
            val storedKeys = mutableListOf<String>()
            try {
                work.execute {
                    val member = access.current(true)
                    work.afterRollback {
                        storedKeys.forEach { key -> runCatching { storage.remove(key) } }
                    }
                    MessageMediaPolicy.requireCount(command.attachments.size)
                    command.attachments.forEach { MessageMediaPolicy.requireUpload(it.content.size.toLong(), it.mediaType) }
                    communicationRequire(
                        command.mentionedMembershipIds.size <= 50,
                        CommunicationFailureKind.INVALID_INPUT,
                        "At most 50 members can be mentioned",
                    )
                    val body = command.body?.trim()?.takeIf { it.isNotEmpty() }
                    val hash =
                        MessagePayloadFingerprint.compute(
                            body,
                            command.attachments,
                            storage,
                            listOf("agency-mentions", command.mentionedMembershipIds.size.toString()) +
                                command.mentionedMembershipIds.sorted(),
                        )
                    val prior = messages.replay(member.organizationId, member.membershipId, command.clientMessageId)
                    if (prior != null) {
                        communicationRequire(
                            prior.originalPayloadHash == hash,
                            CommunicationFailureKind.CONFLICT,
                            "Client message ID already belongs to another message",
                            "COMMUNICATION_CLIENT_MESSAGE_ID_REUSED",
                        )
                        return@execute prior.result()
                    }
                    access.requireMentions(member.organizationId, command.mentionedMembershipIds)
                    val now = clock.instant().truncatedTo(ChronoUnit.MICROS)
                    val attachments =
                        command.attachments.map { upload ->
                            val stored = storage.store(upload.content, upload.mediaType, upload.originalFilename)
                            storedKeys.add(stored.storageKey)
                            MessageMediaPolicy.requireMedia(stored.sizeBytes, stored.mediaType, upload.mediaType)
                            communicationRequire(
                                stored.sizeBytes == upload.content.size.toLong(),
                                CommunicationFailureKind.INVALID_INPUT,
                                "Stored media size differs from uploaded content",
                            )
                            MessageAttachment(
                                UUID.randomUUID().toString(),
                                stored.mediaType,
                                upload.originalFilename?.take(255),
                                stored.sizeBytes,
                                stored.storageKey,
                                now,
                            )
                        }
                    val message =
                        AgencyMessage(
                            UUID.randomUUID().toString(),
                            member.organizationId,
                            member.membershipId,
                            member.name,
                            body,
                            command.clientMessageId,
                            hash,
                            now,
                            now,
                            attachments,
                            command.mentionedMembershipIds,
                        )
                    messages.save(message, true)
                    val stream = agencyStreamKey(member.organizationId)
                    updates.changed(stream, stream)
                    message.result()
                }
            } catch (failure: Exception) {
                storedKeys.forEach { runCatching { storage.remove(it) } }
                throw failure
            }
        }

    override fun edit(command: EditAgencyMessageCommand): AgencyMessageResult =
        boundary.execute {
            work.execute {
                val member = access.current(true)
                val message =
                    requireMessage(member.organizationId, command.id)
                        .edit(member.membershipId, command.expectedUpdatedAt, command.body, clock.instant().truncatedTo(ChronoUnit.MICROS))
                messages.save(message, false)
                val stream = agencyStreamKey(member.organizationId)
                updates.changed(stream, stream)
                message.result()
            }
        }

    override fun markRead(messageId: String) =
        boundary.execute {
            work.execute {
                val member = access.current(true, requireSend = false)
                requireMessage(member.organizationId, messageId)
                messages.markRead(member.organizationId, member.membershipId, messageId)
            }
        }

    override fun media(
        messageId: String,
        attachmentId: String,
    ): MessageMediaResult =
        boundary.execute {
            work.execute {
                val member = access.current(false)
                val message = requireMessage(member.organizationId, messageId)
                val attachment = message.attachments.find { it.id == attachmentId } ?: missing()
                storage.download(attachment)
            }
        }

    private fun requireMessage(
        organizationId: String,
        id: String,
    ) = messages.message(organizationId, id) ?: missing()

    private fun missing(): Nothing =
        throw CommunicationFailure(
            "COMMUNICATION_NOT_FOUND",
            CommunicationFailureKind.NOT_FOUND,
            "Message not found",
        )

    private fun AgencyMessage.result() =
        AgencyMessageResult(
            id,
            senderMembershipId,
            senderName,
            body,
            clientMessageId,
            createdAt,
            updatedAt,
            attachments.map { MessageAttachmentResult(it.id, it.mediaType, it.originalFilename, it.sizeBytes) },
            mentionedMembershipIds,
        )
}
