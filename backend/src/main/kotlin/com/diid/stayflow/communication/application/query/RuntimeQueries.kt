package com.diid.stayflow.communication.application.query
import com.diid.stayflow.communication.application.command.CommunicationActorInput

data class VoiceHistoryQuery(
    val actor: CommunicationActorInput,
    val accommodationId: String,
    val channelId: String,
    val before: String? = null,
    val limit: Int = 50,
)

data class VoiceParticipantsQuery(
    val actor: CommunicationActorInput,
    val accommodationId: String,
    val channelId: String,
)
