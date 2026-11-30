package com.diid.stayflow.authentication.domain.exception

import java.time.Instant

/** The old code is no longer usable, but issuing another now would bypass its existing retry limit. */
class OtpCooldownException(
    val retryAt: Instant,
    val retryAfterSeconds: Long,
) : IdentityAuthenticationException("OTP_COOLDOWN") {
    init {
        require(retryAfterSeconds > 0) { "A cooldown must leave time before retrying" }
    }
}
