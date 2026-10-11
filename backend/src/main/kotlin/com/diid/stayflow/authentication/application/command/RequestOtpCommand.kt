package com.diid.stayflow.authentication.application.command

/**
 * Password-proven sign-in OTP for the account behind one email. The email's login identity is resolved first; type only
 * says which role to enter. Absent or HOTEL means the hotel entrance (Owner or Staff); OWNER, STAFF and AGENCY name the
 * chosen role; ADMIN is the separate Admin login. Older apps still send STAFF or HOTEL, which keeps working, and the
 * oldest omit the type, which meant Staff. accommodationId is legacy Staff input only; the email selects the account.
 */
data class RequestOtpCommand(
    val email: String,
    val password: String,
    val accommodationId: String? = null,
    val type: String? = null,
    /** Set by the edge adapter only: the request came through the private admin network. */
    val viaAdminNetwork: Boolean = false,
)
