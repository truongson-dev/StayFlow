package com.diid.stayflow.communication.application.service

import com.diid.stayflow.communication.application.command.EnsureCheckoutChannelCommand
import com.diid.stayflow.communication.application.port.inbound.EnsureCheckoutChannelUseCase
import com.diid.stayflow.communication.application.port.outbound.CommunicationUnitOfWork
import com.diid.stayflow.communication.domain.exception.CommunicationFailureKind
import com.diid.stayflow.communication.domain.exception.communicationRequire
import com.diid.stayflow.communication.domain.model.Channel
import com.diid.stayflow.communication.domain.port.outbound.ChannelRepository
import java.time.Clock

/** Booking owns the request-generation lock and supplies its durable channel identity. */
class EnsureCheckoutChannelService(
    private val channels: ChannelRepository,
    private val work: CommunicationUnitOfWork,
    private val boundary: CommunicationBoundary,
    private val clock: Clock,
) : EnsureCheckoutChannelUseCase {
    override fun execute(command: EnsureCheckoutChannelCommand): String =
        boundary.execute {
            work.execute {
                channels.find(command.channelId)?.let {
                    communicationRequire(
                        it.accommodationId == command.accommodationId && it.checkoutReservationId == command.reservationId,
                        CommunicationFailureKind.CONFLICT,
                        "Checkout channel scope mismatch",
                    )
                    return@execute it.id
                }
                channels
                    .save(
                        Channel.createCheckout(
                            command.channelId,
                            command.accommodationId,
                            command.reservationId,
                            command.name,
                            clock.instant(),
                        ),
                    ).id
            }
        }
}
