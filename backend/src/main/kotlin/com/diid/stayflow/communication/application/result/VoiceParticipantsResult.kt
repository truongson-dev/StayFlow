package com.diid.stayflow.communication.application.result

data class VoiceParticipantResult(
    val staffId: String?,
    val name: String,
    val ownerId: String? = null,
)

data class VoiceParticipantsResult(
    val participants: List<VoiceParticipantResult>,
) {
    val count: Int get() = participants.size
}
