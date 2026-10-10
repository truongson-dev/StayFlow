package com.diid.stayflow.authentication.application.command

data class CreateOwnerAccountCommand(
    val name: String,
    val email: String,
    val phone: String?,
    val password: String,
)
