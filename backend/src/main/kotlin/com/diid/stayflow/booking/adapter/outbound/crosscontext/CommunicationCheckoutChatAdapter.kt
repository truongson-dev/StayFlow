package com.diid.stayflow.booking.adapter.outbound.crosscontext

import com.diid.stayflow.booking.application.port.outbound.CheckoutChatChannels
import com.diid.stayflow.communication.application.command.EnsureCheckoutChannelCommand
import com.diid.stayflow.communication.application.port.inbound.EnsureCheckoutChannelUseCase

class CommunicationCheckoutChatAdapter(
    private val channels: EnsureCheckoutChannelUseCase,
) : CheckoutChatChannels {
    override fun ensure(
        channelId: String,
        accommodationId: String,
        reservationId: String,
    ): String = bookingContext { channels.execute(EnsureCheckoutChannelCommand(channelId, accommodationId, reservationId, "Trả phòng")) }
}
