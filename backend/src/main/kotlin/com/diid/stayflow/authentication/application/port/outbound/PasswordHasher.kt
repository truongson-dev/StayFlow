package com.diid.stayflow.authentication.application.port.outbound

/**
 * Hashes and verifies passwords. Missing accounts still require a dummy verification
 * so they do not take an obvious early-return path compared with existing accounts.
 */
interface PasswordHasher {
    fun passwordHash(password: String): String

    fun passwordMatches(
        password: String,
        hash: String?,
    ): Boolean
}
