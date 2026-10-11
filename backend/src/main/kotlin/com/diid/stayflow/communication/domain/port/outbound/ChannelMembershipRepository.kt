package com.diid.stayflow.communication.domain.port.outbound
import java.time.Instant

interface ChannelMembershipRepository {
    fun joined(
        accommodationId: String,
        channelId: String,
        staffId: String,
    ): Boolean

    fun members(
        accommodationId: String,
        channelId: String,
    ): Set<String>

    fun join(
        accommodationId: String,
        channelId: String,
        staffId: String,
        now: Instant,
    )

    fun leave(
        accommodationId: String,
        channelId: String,
        staffId: String,
        now: Instant,
    )
}
