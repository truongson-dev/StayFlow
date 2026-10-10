package com.diid.stayflow.authentication.adapter.inbound.web.request

import jakarta.validation.constraints.Size

/** Carries a submitted refresh token. */
data class TokenRequest(
    @field:Size(min = 1, max = 8192) val token: String,
)
