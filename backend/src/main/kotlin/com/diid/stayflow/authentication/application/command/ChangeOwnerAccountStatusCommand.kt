package com.diid.stayflow.authentication.application.command

data class ChangeOwnerAccountStatusCommand(
    val ownerId: String,
    val active: Boolean,
)
