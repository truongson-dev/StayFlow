package com.diid.stayflow.authentication.domain.exception

/**
 * An expected authentication rejection may still require saving an attempt count or revoking a token family.
 * The application treats these failures separately from technical errors that require rollback.
 */
open class IdentityAuthenticationException(
    val code: String = "AUTHENTICATION_FAILED",
) : RuntimeException(code) {
    companion object {
        /**
         * R6-web-22: a correctly signed Guest token whose stay has ended (checked out, closed or past its expiry). Only a
         * verified signature reaches it, so it tells a guest "your stay is over" without helping anyone probe tokens.
         */
        const val STAY_ENDED = "AUTHENTICATION_STAY_ENDED"
    }
}
