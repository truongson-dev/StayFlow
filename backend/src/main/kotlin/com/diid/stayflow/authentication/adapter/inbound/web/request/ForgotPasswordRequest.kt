package com.diid.stayflow.authentication.adapter.inbound.web.request

import jakarta.validation.constraints.Email
import jakarta.validation.constraints.NotBlank
import jakarta.validation.constraints.Pattern
import jakarta.validation.constraints.Size

/** Asks for a reset OTP by email alone. type and accommodationId are ignored hints of older apps, except type ADMIN. */
data class ForgotPasswordRequest(
    @field:Email @field:NotBlank @field:Size(max = 254) val email: String,
    @field:Size(max = 255) val accommodationId: String? = null,
    @field:Pattern(regexp = "STAFF|OWNER|AGENCY|ADMIN|HOTEL") val type: String? = null,
)
