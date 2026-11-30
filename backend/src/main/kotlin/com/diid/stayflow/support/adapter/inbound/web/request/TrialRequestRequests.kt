package com.diid.stayflow.support.adapter.inbound.web.request

import jakarta.validation.constraints.Email
import jakarta.validation.constraints.NotBlank
import jakarta.validation.constraints.Size

/** `captchaToken` is the reCAPTCHA response. */
data class SubmitTrialRequestRequest(
    @field:NotBlank @field:Size(max = 120) val fullName: String,
    @field:NotBlank @field:Size(max = 32) val phone: String,
    @field:NotBlank @field:Email @field:Size(max = 254) val email: String,
    @field:NotBlank @field:Size(max = 500) val need: String,
    @field:Size(max = 2000) val note: String? = null,
    @field:Size(max = 4096) val captchaToken: String? = null,
)

/** `cancelReason` (UNREACHABLE, NO_LONGER_NEEDED, INVALID or OTHER) is required with CANCELLED; `cancelNote` is internal. */
data class TrialRequestStatusRequest(
    @field:NotBlank val status: String,
    val cancelReason: String? = null,
    @field:Size(max = 500) val cancelNote: String? = null,
)
