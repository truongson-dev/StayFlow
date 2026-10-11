package com.diid.stayflow.authentication.application.command

data class ConsumeActionVerificationCommand(
    val actorType: String,
    val actorId: String,
    val actorAccommodationId: String?,
    val actionMaterial: String,
    val challengeId: String,
    val code: String,
    val scope: ActionVerificationScope,
)
