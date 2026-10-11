package com.diid.stayflow.authentication.adapter.inbound.web.response

import java.time.Instant

/** Guests receive access tokens only; a reservation does not own a staff or owner refresh session. */
data class IdentityTokenResponse(
    val accessToken: String,
    val refreshToken: String?,
    val expiresAt: Instant,
    val tokenType: String,
    val status: String = "AUTHENTICATED",
    val serverTime: Instant,
)
