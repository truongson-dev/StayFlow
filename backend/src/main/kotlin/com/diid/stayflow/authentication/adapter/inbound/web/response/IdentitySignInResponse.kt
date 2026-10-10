package com.diid.stayflow.authentication.adapter.inbound.web.response

import java.time.Instant

data class IdentitySignInResponse(
    val status: String,
    val accessToken: String,
    val refreshToken: String?,
    val expiresAt: Instant,
    val tokenType: String,
    val serverTime: Instant,
)
