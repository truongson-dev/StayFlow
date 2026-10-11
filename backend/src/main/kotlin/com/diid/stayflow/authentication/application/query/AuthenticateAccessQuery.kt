package com.diid.stayflow.authentication.application.query

/**
 * The access token to verify before supplying the current identity to HTTP access checks.
 */
data class AuthenticateAccessQuery(
    val accessToken: String,
    /** Set by the edge adapter only: the request came through the private admin network. */
    val viaAdminNetwork: Boolean = false,
)
