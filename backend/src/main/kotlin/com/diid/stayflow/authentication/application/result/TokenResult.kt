package com.diid.stayflow.authentication.application.result

import java.time.Instant

/**
 * The token result at the application boundary; refreshToken is null for guests.
 * Do not log these tokens or treat access expiry as the original reservation expiry.
 */
data class TokenResult(
    val accessToken: String,
    val refreshToken: String?,
    val expiresAt: Instant,
    val tokenType: String = "Bearer",
)
