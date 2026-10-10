package com.diid.stayflow.communication.application.command

/** Caller-facing identity facts; domain actor types remain internal to Communication. */
data class CommunicationActorInput(
    val kind: String,
    val id: String,
    val accommodationId: String?,
)
