package com.diid.stayflow.authentication.application.command

/**
 * An OTP proof for an issued challenge; use the code for verification without echoing it in the response.
 */
data class VerifyOtpCommand(
    val challengeId: String,
    val code: String,
    /** Set by the edge adapter only: the request came through the private admin network. */
    val viaAdminNetwork: Boolean = false,
)
