package com.diid.stayflow.authentication.adapter.inbound.web.request

import jakarta.validation.constraints.Pattern
import jakarta.validation.constraints.Size

data class ResetPasswordRequest(
    @field:Size(min = 1, max = 255) val challengeId: String,
    @field:Pattern(regexp = "[0-9]{6}") val code: String,
    @field:Size(min = 6, max = 128) val password: String,
)
