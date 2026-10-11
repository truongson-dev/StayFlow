package com.diid.stayflow.communication.application.command
import com.diid.stayflow.communication.application.command.CommunicationActorInput
import java.time.Instant

data class VoiceChannelCommand(
    val actor: CommunicationActorInput,
    val accommodationId: String,
    val channelId: String,
)

data class LeaveVoiceSessionCommand(
    val session: VoiceSessionCommand,
    val reason: String?,
)

data class VoiceSessionCommand(
    val actor: CommunicationActorInput,
    val accommodationId: String,
    val channelId: String,
    val sessionId: String,
)
