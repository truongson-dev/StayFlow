package com.diid.stayflow.authentication.application.command

data class ResetPasswordByLinkCommand(
    val token: String,
    val password: String,
)
