package com.diid.stayflow.communication.application.service
import com.diid.stayflow.communication.application.command.ChannelCommand
import com.diid.stayflow.communication.application.port.inbound.JoinChannelUseCase
import com.diid.stayflow.communication.application.port.outbound.CommunicationUnitOfWork
import com.diid.stayflow.communication.application.result.ChannelMembershipResult
import com.diid.stayflow.communication.domain.port.outbound.ChannelMembershipRepository
import com.diid.stayflow.communication.domain.service.ChannelMembershipPolicy
import java.time.Clock

class JoinChannelService(
    private val memberships: ChannelMembershipRepository,
    private val scoped: ScopedChannelReader,
    private val access: ChannelAccessService,
    private val work: CommunicationUnitOfWork,
    private val boundary: CommunicationBoundary,
    private val clock: Clock,
    private val policy: ChannelMembershipPolicy = ChannelMembershipPolicy(),
) : JoinChannelUseCase {
    override fun execute(command: ChannelCommand) =
        boundary.execute {
            work.execute {
                val actor = command.actor.toDomainActor()
                policy.requireStaff(actor, command.accommodationId)
                access.requireScope(actor, command.accommodationId)
                val channel = scoped.read(command.accommodationId, command.channelId, true)
                access.requireRead(actor, channel)
                policy.requireJoinable(channel)
                memberships.join(channel.accommodationId, channel.id, actor.id, clock.instant())
                ChannelMembershipResult(true)
            }
        }
}
