package com.diid.stayflow.authentication.application.command

/** actionMaterial is canonical server-generated context, never an opaque client-provided digest. */
data class RequestActionVerificationCommand(
    val actorType: String,
    val actorId: String,
    val actorAccommodationId: String?,
    val actionMaterial: String,
    val scope: ActionVerificationScope,
)
