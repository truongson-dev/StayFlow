package com.diid.stayflow.communication.application.service
import com.diid.stayflow.communication.application.port.inbound.ReadChannelMessageNotificationPolicyUseCase
import com.diid.stayflow.communication.application.port.outbound.CommunicationUnitOfWork
import com.diid.stayflow.communication.application.query.ReadChannelMessageNotificationPolicyQuery
import com.diid.stayflow.communication.application.result.ChannelMessageNotificationPolicyResult
import com.diid.stayflow.communication.domain.exception.CommunicationFailure
import com.diid.stayflow.communication.domain.exception.CommunicationFailureKind
import com.diid.stayflow.communication.domain.model.CommunicationActor
import com.diid.stayflow.communication.domain.model.CommunicationActorKind
import com.diid.stayflow.communication.domain.port.outbound.ChannelMembershipRepository
import com.diid.stayflow.communication.domain.port.outbound.ChannelRepository
import com.diid.stayflow.communication.domain.port.outbound.MessageRepository

class ReadChannelMessageNotificationPolicyService(
    private val memberships: ChannelMembershipRepository,
    private val channels: ChannelRepository,
    private val messages: MessageRepository,
    private val access: ChannelAccessService,
    private val work: CommunicationUnitOfWork,
    private val boundary: CommunicationBoundary,
) : ReadChannelMessageNotificationPolicyUseCase {
    override fun execute(query: ReadChannelMessageNotificationPolicyQuery) =
        boundary.execute {
            work.execute transaction@{
                val channel =
                    channels.findScoped(query.accommodationId, query.channelId)
                        ?: return@transaction ChannelMessageNotificationPolicyResult(false)
                val message = messages.find(query.messageId)
                if (!channel.active || message == null || message.channelId != channel.id ||
                    message.accommodationId != channel.accommodationId || message.senderStaffId == query.staffId ||
                    // A request's holder hears its guest without opening the chat; access below checks the holder.
                    (channel.internal && !memberships.joined(query.accommodationId, query.channelId, query.staffId))
                ) {
                    return@transaction ChannelMessageNotificationPolicyResult(false)
                }
                try {
                    access.requireRead(CommunicationActor(CommunicationActorKind.STAFF, query.staffId, query.accommodationId), channel)
                    ChannelMessageNotificationPolicyResult(true)
                } catch (failure: CommunicationFailure) {
                    if (failure.kind in
                        setOf(
                            CommunicationFailureKind.FORBIDDEN,
                            CommunicationFailureKind.UNAUTHENTICATED,
                            CommunicationFailureKind.NOT_FOUND,
                        )
                    ) {
                        ChannelMessageNotificationPolicyResult(false)
                    } else {
                        throw failure
                    }
                }
            }
        }
}
