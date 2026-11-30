package com.diid.stayflow.communication.application.service

import com.diid.stayflow.communication.application.command.ChannelCommand
import com.diid.stayflow.communication.application.port.inbound.ArchiveChannelUseCase
import com.diid.stayflow.communication.application.port.outbound.ChannelMessageMetrics
import com.diid.stayflow.communication.application.port.outbound.CommunicationAuthorization
import com.diid.stayflow.communication.application.port.outbound.CommunicationStaffActivity
import com.diid.stayflow.communication.application.port.outbound.CommunicationUnitOfWork
import com.diid.stayflow.communication.application.port.outbound.CommunicationUpdates
import com.diid.stayflow.communication.application.result.ChannelResult
import com.diid.stayflow.communication.domain.exception.CommunicationFailureKind
import com.diid.stayflow.communication.domain.exception.communicationRequire
import com.diid.stayflow.communication.domain.port.outbound.ChannelRepository
import java.time.Clock

class ArchiveChannelService(
    private val channels: ChannelRepository,
    private val scoped: ScopedChannelReader,
    private val authorization: CommunicationAuthorization,
    private val work: CommunicationUnitOfWork,
    private val updates: CommunicationUpdates,
    private val boundary: CommunicationBoundary,
    private val clock: Clock,
    private val activity: CommunicationStaffActivity,
    private val metrics: ChannelMessageMetrics,
) : ArchiveChannelUseCase {
    override fun execute(command: ChannelCommand): ChannelResult =
        boundary.execute {
            work.execute {
                val actor = command.actor.toDomainActor()
                authorization.validate(actor, command.accommodationId)
                authorization.requireCapability(actor, command.accommodationId, "communication.channel.manage")
                val channel = scoped.read(command.accommodationId, command.channelId, true)
                authorization.validate(actor, command.accommodationId)
                authorization.requireCapability(actor, command.accommodationId, "communication.channel.manage")
                communicationRequire(
                    channel.internal,
                    CommunicationFailureKind.CONFLICT,
                    "The request controls its chat lifecycle",
                    "COMMUNICATION_TASK_CHANNEL_LOCKED",
                )
                channels.save(channel.archive(clock.instant())).result(metrics).also {
                    activity.append(actor, command.accommodationId, "communication.channel.archive", it.id, it.updatedAt)
                    updates.changed(it.accommodationId, it.id)
                }
            }
        }
}
