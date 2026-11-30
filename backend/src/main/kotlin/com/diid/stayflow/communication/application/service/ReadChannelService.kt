package com.diid.stayflow.communication.application.service

import com.diid.stayflow.communication.application.command.ChannelCommand
import com.diid.stayflow.communication.application.port.inbound.ReadChannelUseCase
import com.diid.stayflow.communication.application.port.outbound.ChannelMessageMetrics
import com.diid.stayflow.communication.application.port.outbound.CommunicationUnitOfWork
import com.diid.stayflow.communication.application.result.ChannelResult

class ReadChannelService(
    private val scoped: ScopedChannelReader,
    private val access: ChannelAccessService,
    private val work: CommunicationUnitOfWork,
    private val boundary: CommunicationBoundary,
    private val metrics: ChannelMessageMetrics,
) : ReadChannelUseCase {
    override fun execute(command: ChannelCommand): ChannelResult =
        boundary.execute {
            work.execute {
                val actor = command.actor.toDomainActor()
                val channel = scoped.read(command.accommodationId, command.channelId)
                access.requireRead(actor, channel)
                // Private checkout chat becomes read-only with its request, while retaining readable history.
                channel.result(metrics).copy(active = channel.active && !access.checkoutReadOnly(channel))
            }
        }
}
