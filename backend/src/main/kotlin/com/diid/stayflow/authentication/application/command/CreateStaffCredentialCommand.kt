package com.diid.stayflow.authentication.application.command

data class CreateStaffCredentialCommand(
    val staffId: String,
    val accommodationId: String,
    val password: String,
    val now: java.time.Instant,
)
