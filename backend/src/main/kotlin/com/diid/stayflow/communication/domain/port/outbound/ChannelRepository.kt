package com.diid.stayflow.communication.domain.port.outbound

import com.diid.stayflow.communication.domain.model.Channel

interface ChannelRepository {
    fun find(
        id: String,
        lock: Boolean = false,
    ): Channel?

    fun findScoped(
        accommodationId: String,
        id: String,
        lock: Boolean = false,
    ): Channel?

    fun findTask(taskId: String): Channel?

    fun list(
        accommodationId: String,
        afterId: String?,
        limit: Int,
    ): List<Channel>

    fun save(channel: Channel): Channel
}
