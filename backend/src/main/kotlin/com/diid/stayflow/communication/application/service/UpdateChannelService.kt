package com.diid.stayflow.communication.application.service

import com.diid.stayflow.communication.application.command.UpdateChannelCommand
import com.diid.stayflow.communication.application.port.inbound.UpdateChannelUseCase
import com.diid.stayflow.communication.application.port.outbound.ChannelMessageMetrics
import com.diid.stayflow.communication.application.port.outbound.CommunicationAuthorization
import com.diid.stayflow.communication.application.port.outbound.CommunicationStaffActivity
import com.diid.stayflow.communication.application.port.outbound.CommunicationUnitOfWork
import com.diid.stayflow.communication.application.port.outbound.CommunicationUpdates
import com.diid.stayflow.communication.application.result.ChannelResult
import com.diid.stayflow.communication.domain.port.outbound.ChannelRepository
import java.time.Clock

class UpdateChannelService(
    private val channels: ChannelRepository,
    private val scoped: ScopedChannelReader,
    private val authorization: CommunicationAuthorization,
    private val work: CommunicationUnitOfWork,
    private val updates: CommunicationUpdates,
    private val boundary: CommunicationBoundary,
    private val clock: Clock,
    private val activity: CommunicationStaffActivity,
    private val metrics: ChannelMessageMetrics,
) : UpdateChannelUseCase {
    override fun execute(command: UpdateChannelCommand): ChannelResult =
        boundary.execute {
            work.execute {
                val actor = command.actor.toDomainActor()
                authorization.validate(actor, command.accommodationId)
                authorization.requireCapability(actor, command.accommodationId, "communication.channel.manage")
                val channel = scoped.read(command.accommodationId, command.channelId, true)
                authorization.validate(actor, command.accommodationId)
                authorization.requireCapability(actor, command.accommodationId, "communication.channel.manage")
                channels.save(channel.rename(command.name, command.description, command.sortOrder, clock.instant())).result(metrics).also {
                    activity.appendChange(
                        actor,
                        command.accommodationId,
                        "communication.channel.update",
                        it.id,
                        it.updatedAt,
                        mapOf(
                            "name" to mapOf("before" to channel.name, "after" to it.name),
                            "sortOrder" to mapOf("before" to channel.sortOrder, "after" to it.sortOrder),
                            "description" to mapOf("before" to channel.description, "after" to it.description),
                        ),
                    )
                    updates.changed(it.accommodationId, it.id)
                }
            }
        }
}
