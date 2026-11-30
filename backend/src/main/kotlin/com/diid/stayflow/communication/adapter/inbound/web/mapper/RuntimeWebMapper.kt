package com.diid.stayflow.communication.adapter.inbound.web.mapper
import com.diid.stayflow.communication.adapter.inbound.web.response.PttDeviceResponse
import com.diid.stayflow.communication.adapter.inbound.web.response.VoiceJoinResponse
import com.diid.stayflow.communication.adapter.inbound.web.response.VoiceParticipantResponse
import com.diid.stayflow.communication.adapter.inbound.web.response.VoiceParticipantsResponse
import com.diid.stayflow.communication.adapter.inbound.web.response.VoiceSessionResponse
import com.diid.stayflow.communication.application.result.PttDeviceResult
import com.diid.stayflow.communication.application.result.VoiceJoinResult
import com.diid.stayflow.communication.application.result.VoiceParticipantsResult
import com.diid.stayflow.communication.application.result.VoiceSessionResult

class RuntimeWebMapper {
    fun pttDevice(result: PttDeviceResult) = PttDeviceResponse(result.channelUuid, result.expiresAt)

    fun session(result: VoiceSessionResult) =
        VoiceSessionResponse(result.id, result.channelId, result.staffId, result.joinedAt, result.leftAt, result.lastSeenAt, result.ownerId)

    fun join(result: VoiceJoinResult) =
        VoiceJoinResponse(
            session(result.session),
            result.serverUrl,
            result.roomName,
            result.participantIdentity,
            result.accessToken,
            result.tokenExpiresAt,
            result.heartbeatIntervalSeconds,
            result.leaseSeconds,
            result.backgroundPttSupported,
            result.backgroundPttExpiresAt,
        )

    fun participants(result: VoiceParticipantsResult) =
        VoiceParticipantsResponse(
            result.count,
            result.participants.map {
                VoiceParticipantResponse(it.staffId, it.name, it.ownerId)
            },
        )
}
