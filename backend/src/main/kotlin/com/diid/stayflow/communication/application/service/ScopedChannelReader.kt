package com.diid.stayflow.communication.application.service

import com.diid.stayflow.communication.domain.exception.CommunicationFailureKind
import com.diid.stayflow.communication.domain.exception.communicationRequire
import com.diid.stayflow.communication.domain.model.Channel
import com.diid.stayflow.communication.domain.port.outbound.ChannelRepository

class ScopedChannelReader(
    private val channels: ChannelRepository,
) {
    fun read(
        accommodationId: String,
        channelId: String,
        lock: Boolean = false,
    ): Channel {
        val channel = channels.findScoped(accommodationId, channelId, lock)
        communicationRequire(
            channel != null && channel.accommodationId == accommodationId,
            CommunicationFailureKind.NOT_FOUND,
            "Channel was not found",
        )
        return channel!!
    }
}
