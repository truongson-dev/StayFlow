package com.diid.stayflow.communication.application.service

import com.diid.stayflow.communication.application.port.inbound.ListChannelsUseCase
import com.diid.stayflow.communication.application.port.outbound.ChannelMessageMetric
import com.diid.stayflow.communication.application.port.outbound.ChannelMessageMetrics
import com.diid.stayflow.communication.application.port.outbound.CommunicationAuthorization
import com.diid.stayflow.communication.application.port.outbound.CommunicationProfiles
import com.diid.stayflow.communication.application.port.outbound.CommunicationUnitOfWork
import com.diid.stayflow.communication.application.query.ListChannelsQuery
import com.diid.stayflow.communication.application.result.ChannelPageResult
import com.diid.stayflow.communication.application.result.ChannelResult
import com.diid.stayflow.communication.domain.exception.CommunicationFailure
import com.diid.stayflow.communication.domain.exception.CommunicationFailureKind
import com.diid.stayflow.communication.domain.exception.communicationRequire
import com.diid.stayflow.communication.domain.model.Channel
import com.diid.stayflow.communication.domain.port.outbound.ChannelRepository
import com.diid.stayflow.communication.domain.port.outbound.MessageRepository

class ListChannelsService(
    private val channels: ChannelRepository,
    private val access: ChannelAccessService,
    private val authorization: CommunicationAuthorization,
    private val work: CommunicationUnitOfWork,
    private val boundary: CommunicationBoundary,
    private val metrics: ChannelMessageMetrics,
    private val messages: MessageRepository,
    private val profiles: CommunicationProfiles,
) : ListChannelsUseCase {
    override fun execute(query: ListChannelsQuery): ChannelPageResult =
        boundary.execute {
            work.execute page@{
                val actor = query.actor.toDomainActor()
                authorization.validate(actor, query.accommodationId)
                communicationRequire(query.limit in 1..100, CommunicationFailureKind.INVALID_INPUT, "Limit must be between 1 and 100")
                if (query.taskId != null) {
                    val channel = channels.findTask(query.taskId)
                    if (channel == null ||
                        channel.accommodationId != query.accommodationId
                    ) {
                        return@page ChannelPageResult(emptyList(), null)
                    }
                    access.requireRead(actor, channel)
                    return@page ChannelPageResult(previewed(listOf(channel.result(metrics))), null)
                }
                // Bound work independently of private task history. The cursor tracks scanned rows,
                // so an empty visible page with a cursor is not the end of the listing.
                val scanLimit = minOf(query.limit * 4, 200)
                val candidates = channels.list(query.accommodationId, query.afterId, scanLimit + 1)
                val visible = mutableListOf<Channel>()
                var scanned = 0
                for (channel in candidates.take(scanLimit)) {
                    val allowed =
                        try {
                            if (channel.checkoutReservationId != null) {
                                // Mobile discovers open checkout chats here; the same read policy owns access.
                                access.requireRead(actor, channel)
                                channel.active && !access.checkoutReadOnly(channel)
                            } else {
                                access.requireParticipant(actor, channel)
                                true
                            }
                        } catch (failure: CommunicationFailure) {
                            if (failure.kind == CommunicationFailureKind.FORBIDDEN) false else throw failure
                        }
                    if (allowed) visible.add(channel)
                    scanned++
                    if (visible.size == query.limit) break
                }
                // One grouped read for the whole page (R6-web-16), never one per channel.
                val counted = metrics.of(query.accommodationId, visible.map { it.id })
                ChannelPageResult(
                    previewed(visible.map { it.result(counted[it.id] ?: ChannelMessageMetric.NONE) }),
                    if (scanned < candidates.size) candidates[scanned - 1].id else null,
                )
            }
        }

    /** Adds each readable channel's newest message, read in one statement for the whole page. */
    private fun previewed(channels: List<ChannelResult>): List<ChannelResult> {
        val latest = messages.latest(channels.map { it.id })
        val names =
            latest.values
                .mapNotNull { message -> message.senderStaffId?.let { message.accommodationId to it } }
                .distinct()
                .associateWith { (accommodationId, staffId) -> profiles.read(accommodationId, staffId)?.name }
        val ownerNames =
            latest.values
                .mapNotNull { it.senderOwnerId }
                .distinct()
                .associateWith { profiles.readOwner(it)?.name }
        return channels.map { channel ->
            val message = latest[channel.id] ?: return@map channel
            channel.copy(
                lastMessage =
                    message.result(
                        message.senderOwnerId?.let(ownerNames::get) ?: message.senderStaffId?.let { names[message.accommodationId to it] },
                    ),
            )
        }
    }
}
