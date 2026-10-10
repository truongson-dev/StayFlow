package com.diid.stayflow.communication.application.port.outbound

import java.time.Instant

/** How many messages a channel holds and when the newest was sent (R6-web-16); messages are never deleted. */
data class ChannelMessageMetric(
    val messageCount: Long,
    val lastMessageAt: Instant?,
) {
    companion object {
        val NONE = ChannelMessageMetric(0, null)
    }
}

fun interface ChannelMessageMetrics {
    /** Reads every listed channel of [accommodationId] in one grouped query; a channel without messages is left out. */
    fun of(
        accommodationId: String,
        channelIds: Collection<String>,
    ): Map<String, ChannelMessageMetric>
}
