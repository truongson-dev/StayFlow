package com.diid.stayflow.communication.application.service

import com.diid.stayflow.communication.application.command.SubscribeCommunicationStreamCommand
import com.diid.stayflow.communication.application.port.inbound.PulseCommunicationStreamsUseCase
import com.diid.stayflow.communication.application.port.inbound.SubscribeCommunicationStreamUseCase
import com.diid.stayflow.communication.application.port.outbound.CommunicationIdentity
import com.diid.stayflow.communication.application.port.outbound.CommunicationStreamSink
import com.diid.stayflow.communication.application.port.outbound.CommunicationStreamSubscribers
import com.diid.stayflow.communication.application.port.outbound.CommunicationUnitOfWork
import com.diid.stayflow.communication.application.result.CommunicationStreamEvent

class CommunicationStreamService(
    private val identity: CommunicationIdentity,
    private val scoped: ScopedChannelReader,
    private val access: ChannelAccessService,
    private val work: CommunicationUnitOfWork,
    private val boundary: CommunicationBoundary,
    private val subscribers: CommunicationStreamSubscribers,
) : SubscribeCommunicationStreamUseCase,
    PulseCommunicationStreamsUseCase {
    override fun execute(
        command: SubscribeCommunicationStreamCommand,
        sink: CommunicationStreamSink,
    ) {
        try {
            authorize(command)
            subscribers.register(
                command.accommodationId,
                command.channelId,
                object : CommunicationStreamSink by sink {
                    override fun send(event: CommunicationStreamEvent) {
                        // Re-resolve identity and channel access for initial, committed and heartbeat events.
                        authorize(command)
                        sink.send(event)
                    }
                },
            )
        } catch (failure: Exception) {
            try {
                sink.close()
            } catch (_: Exception) {
                // Preserve the authorization/registration failure.
            }
            throw failure
        }
    }

    override fun execute() = subscribers.refreshAll()

    private fun authorize(command: SubscribeCommunicationStreamCommand) =
        boundary.execute {
            val actor = identity.authenticate(command.token).toDomainActor()
            work.execute { access.requireRead(actor, scoped.read(command.accommodationId, command.channelId)) }
        }
}
