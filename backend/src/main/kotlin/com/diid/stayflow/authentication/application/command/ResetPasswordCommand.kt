package com.diid.stayflow.authentication.application.command

/**
 * Contains both the OTP and new password; avoid logging the complete command.
 */
data class ResetPasswordCommand(
    val challengeId: String,
    val code: String,
    val password: String,
    /** Set by the edge adapter only: the request came through the private admin network. */
    val viaAdminNetwork: Boolean = false,
)
