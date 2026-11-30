package com.diid.stayflow.authentication.application.command

/**
 * The complete refresh token contains both jti and secret; jti alone cannot authorize rotation.
 */
data class RefreshIdentityCommand(
    val refreshToken: String,
    /** Set by the edge adapter only: the request came through the private admin network. */
    val viaAdminNetwork: Boolean = false,
)
