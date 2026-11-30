package com.diid.stayflow.communication.application.result

import java.time.Instant

data class VoiceSessionResult(
    val id: String,
    val channelId: String,
    val staffId: String?,
    val joinedAt: Instant,
    val leftAt: Instant?,
    val lastSeenAt: Instant,
    val ownerId: String? = null,
)

data class VoiceJoinResult(
    val session: VoiceSessionResult,
    val serverUrl: String,
    val roomName: String,
    val participantIdentity: String,
    val accessToken: String,
    val tokenExpiresAt: Instant,
    val heartbeatIntervalSeconds: Long = 20,
    val leaseSeconds: Long = 60,
    val backgroundPttSupported: Boolean = false,
    val backgroundPttExpiresAt: Instant? = null,
)
