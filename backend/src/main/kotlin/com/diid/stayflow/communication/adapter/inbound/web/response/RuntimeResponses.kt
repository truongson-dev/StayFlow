package com.diid.stayflow.communication.adapter.inbound.web.response

import java.time.Instant

data class VoiceSessionResponse(
    val id: String,
    val channelId: String,
    val staffId: String?,
    val joinedAt: Instant,
    val leftAt: Instant?,
    val lastSeenAt: Instant,
    val ownerId: String? = null,
)

data class VoiceJoinResponse(
    val session: VoiceSessionResponse,
    val serverUrl: String,
    val roomName: String,
    val participantIdentity: String,
    val accessToken: String,
    val tokenExpiresAt: Instant,
    val heartbeatIntervalSeconds: Long,
    val leaseSeconds: Long,
    val backgroundPttSupported: Boolean = false,
    val backgroundPttExpiresAt: Instant? = null,
)

data class VoiceParticipantResponse(
    val staffId: String?,
    val name: String,
    val ownerId: String? = null,
)

data class VoiceParticipantsResponse(
    val count: Int,
    val participants: List<VoiceParticipantResponse>,
)
