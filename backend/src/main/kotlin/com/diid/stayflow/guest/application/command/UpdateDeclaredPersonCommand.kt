package com.diid.stayflow.guest.application.command

data class UpdateDeclaredPersonCommand(
    val accommodationId: String,
    val identityId: String,
    val person: PersonInput,
)
