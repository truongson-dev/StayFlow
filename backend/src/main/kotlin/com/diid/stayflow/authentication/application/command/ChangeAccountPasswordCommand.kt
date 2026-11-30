package com.diid.stayflow.authentication.application.command

data class ChangeAccountPasswordCommand(
    val currentPassword: String,
    val newPassword: String,
)
