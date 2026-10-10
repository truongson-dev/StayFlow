package com.diid.stayflow.authentication.adapter.inbound.web.request

import jakarta.validation.constraints.Email
import jakarta.validation.constraints.NotBlank
import jakarta.validation.constraints.Pattern
import jakarta.validation.constraints.Size

/**
 * Password-proven sign-in OTP for the account behind an email. type is an optional hint: absent or HOTEL enters a hotel
 * account (Owner or Staff), OWNER, STAFF and AGENCY enter the chosen role, ADMIN is the separate Admin login.
 * Apps released before accounts shared one login still send STAFF or HOTEL.
 */
data class RequestOtpRequest(
    @field:Email @field:NotBlank @field:Size(max = 254) val email: String,
    @field:Size(min = 1, max = 128) val password: String,
    @field:Size(max = 255) val accommodationId: String? = null,
    @field:Pattern(regexp = "STAFF|OWNER|AGENCY|ADMIN|HOTEL") val type: String? = null,
)
