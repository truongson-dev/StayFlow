package com.diid.stayflow.guest.application.command

/** Corrects the eight document fields of the same assigned person, never their stay or profile link. */
data class CorrectGuestIdentityCommand(
    val accommodationId: String,
    val identityId: String,
    val person: PersonInput,
    val reason: String?,
)
