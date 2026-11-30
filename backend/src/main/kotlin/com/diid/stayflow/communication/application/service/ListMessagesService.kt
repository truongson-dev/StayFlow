package com.diid.stayflow.communication.application.service

import com.diid.stayflow.communication.application.port.inbound.ListMessagesUseCase
import com.diid.stayflow.communication.application.port.outbound.CommunicationProfiles
import com.diid.stayflow.communication.application.port.outbound.CommunicationUnitOfWork
import com.diid.stayflow.communication.application.query.ListMessagesQuery
import com.diid.stayflow.communication.application.result.MessageResult
import com.diid.stayflow.communication.domain.exception.CommunicationFailureKind
import com.diid.stayflow.communication.domain.exception.communicationRequire
import com.diid.stayflow.communication.domain.port.outbound.MessageRepository

class ListMessagesService(
    private val messages: MessageRepository,
    private val scoped: ScopedChannelReader,
    private val access: ChannelAccessService,
    private val work: CommunicationUnitOfWork,
    private val boundary: CommunicationBoundary,
    private val profiles: CommunicationProfiles,
) : ListMessagesUseCase {
    override fun execute(query: ListMessagesQuery): List<MessageResult> =
        boundary.execute {
            work.execute {
                val actor = query.actor.toDomainActor()
                val channel = scoped.read(query.accommodationId, query.channelId)
                access.requireRead(actor, channel)
                communicationRequire(query.limit in 1..100, CommunicationFailureKind.INVALID_INPUT, "Limit must be between 1 and 100")
                val page = messages.list(channel.id, query.afterId, query.limit)
                val names =
                    page.mapNotNull { it.senderStaffId }.distinct().associateWith {
                        profiles
                            .read(
                                channel.accommodationId,
                                it,
                            )?.name
                    }
                val ownerNames = page.mapNotNull { it.senderOwnerId }.distinct().associateWith { profiles.readOwner(it)?.name }
                page.map { it.result(it.senderOwnerId?.let(ownerNames::get) ?: names[it.senderStaffId]) }
            }
        }
}
