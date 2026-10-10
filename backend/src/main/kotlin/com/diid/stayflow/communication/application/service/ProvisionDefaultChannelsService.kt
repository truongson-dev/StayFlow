package com.diid.stayflow.communication.application.service

import com.diid.stayflow.communication.application.command.ProvisionDefaultChannelsCommand
import com.diid.stayflow.communication.application.port.inbound.ProvisionDefaultChannelsUseCase
import com.diid.stayflow.communication.application.port.outbound.CommunicationUnitOfWork
import com.diid.stayflow.communication.domain.model.Channel
import com.diid.stayflow.communication.domain.port.outbound.ChannelRepository
import java.time.Clock
import java.util.UUID

/**
 * Trusted internal creation without an actor: Property calls it while creating a hotel, in the same transaction, so a
 * new hotel never starts with an empty channel list (R7-android-25). A hotel that already has a channel is left as is.
 */
class ProvisionDefaultChannelsService(
    private val channels: ChannelRepository,
    private val work: CommunicationUnitOfWork,
    private val boundary: CommunicationBoundary,
    private val clock: Clock,
) : ProvisionDefaultChannelsUseCase {
    override fun execute(command: ProvisionDefaultChannelsCommand): Int =
        boundary.execute {
            work.execute {
                if (channels.list(command.accommodationId, null, 1).isNotEmpty()) return@execute 0
                Channel
                    .defaults(command.accommodationId, clock.instant()) { UUID.randomUUID().toString() }
                    .onEach(channels::save)
                    .size
            }
        }
}
