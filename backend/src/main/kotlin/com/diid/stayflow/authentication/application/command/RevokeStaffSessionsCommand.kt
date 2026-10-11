package com.diid.stayflow.authentication.application.command

data class RevokeStaffSessionsCommand(
    val staffId: String,
    val accommodationId: String,
    val now: java.time.Instant,
)
