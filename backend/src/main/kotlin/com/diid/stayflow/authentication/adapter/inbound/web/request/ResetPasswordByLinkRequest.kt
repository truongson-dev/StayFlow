package com.diid.stayflow.authentication.adapter.inbound.web.request

import jakarta.validation.constraints.Pattern
import jakarta.validation.constraints.Size

data class ResetPasswordByLinkRequest(
    @field:Pattern(regexp = "[A-Za-z0-9_-]{43}") val token: String,
    @field:Size(min = 6, max = 128) val password: String,
)
