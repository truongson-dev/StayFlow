package com.diid.stayflow.communication.application.service

import com.diid.stayflow.communication.application.port.inbound.ReadGuestPushTargetUseCase
import com.diid.stayflow.communication.application.port.outbound.CommunicationUnitOfWork
import com.diid.stayflow.communication.application.result.GuestPushTargetResult
import com.diid.stayflow.communication.domain.exception.CommunicationFailure
import com.diid.stayflow.communication.domain.exception.CommunicationFailureKind
import com.diid.stayflow.communication.domain.model.CommunicationActor
import com.diid.stayflow.communication.domain.model.CommunicationActorKind
import com.diid.stayflow.communication.domain.port.outbound.ChannelRepository
import com.diid.stayflow.communication.domain.port.outbound.MessageRepository

class ReadGuestPushTargetService(
    private val channels: ChannelRepository,
    private val messages: MessageRepository,
    private val access: ChannelAccessService,
    private val work: CommunicationUnitOfWork,
    private val boundary: CommunicationBoundary,
) : ReadGuestPushTargetUseCase {
    override fun execute(
        accommodationId: String,
        reservationId: String,
        channelId: String,
        messageId: String,
        requireWritable: Boolean,
    ): GuestPushTargetResult? =
        boundary.execute {
            work.execute transaction@{
                val channel = channels.findScoped(accommodationId, channelId) ?: return@transaction null
                val message = messages.find(messageId) ?: return@transaction null
                if (channel.accommodationId != accommodationId || channel.id != channelId ||
                    message.accommodationId != accommodationId || message.channelId != channelId || message.senderReservationId != null ||
                    channel.internal
                ) {
                    return@transaction null
                }
                try {
                    val guest = CommunicationActor(CommunicationActorKind.GUEST, reservationId, accommodationId)
                    access.requireRead(guest, channel)
                    if (requireWritable && access.guestRecipient(channel) != reservationId) return@transaction null
                } catch (failure: CommunicationFailure) {
                    if (failure.kind in
                        setOf(
                            CommunicationFailureKind.FORBIDDEN,
                            CommunicationFailureKind.UNAUTHENTICATED,
                            CommunicationFailureKind.NOT_FOUND,
                        )
                    ) {
                        return@transaction null
                    }
                    throw failure
                }
                GuestPushTargetResult(channel.taskId, channel.checkoutReservationId, channel.id, message.id)
            }
        }
}
