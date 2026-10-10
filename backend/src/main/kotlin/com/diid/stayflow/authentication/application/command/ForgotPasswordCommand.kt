package com.diid.stayflow.authentication.application.command

/**
 * Asks for a password-reset OTP for a person's email. The reset applies to every role on the email's login identity.
 * type and accommodationId are legacy hints from older apps and mean nothing, except type ADMIN, which names the
 * separate Admin account.
 */
data class ForgotPasswordCommand(
    val email: String,
    val accommodationId: String? = null,
    val type: String? = null,
    /** Set by the edge adapter only: the request came through the private admin network. */
    val viaAdminNetwork: Boolean = false,
)
