package com.diid.stayflow.communication.domain.port.outbound

import com.diid.stayflow.communication.domain.model.Message

interface MessageRepository {
    fun find(id: String): Message?

    fun findClientMessage(
        channelId: String,
        clientMessageId: String,
    ): Message?

    fun list(
        channelId: String,
        afterId: String?,
        limit: Int,
    ): List<Message>

    /** The newest message of each channel that has one, for the channel list preview. */
    fun latest(channelIds: Collection<String>): Map<String, Message>

    fun save(message: Message): Message
}
