package com.diid.stayflow.communication.domain.port.outbound
import com.diid.stayflow.communication.domain.model.VoiceSession

interface VoiceSessionRepository {
    fun find(id: String): VoiceSession?

    fun active(
        channelId: String,
        staffId: String,
    ): VoiceSession?

    fun activeOwner(
        channelId: String,
        ownerId: String,
    ): VoiceSession? = activeInChannel(channelId).firstOrNull { it.ownerId == ownerId }

    fun save(session: VoiceSession): VoiceSession

    fun history(
        channelId: String,
        before: String?,
        limit: Int,
    ): List<VoiceSession>

    fun activeInChannel(channelId: String): List<VoiceSession>

    fun channelIds(
        after: String?,
        limit: Int,
    ): List<String>
}
