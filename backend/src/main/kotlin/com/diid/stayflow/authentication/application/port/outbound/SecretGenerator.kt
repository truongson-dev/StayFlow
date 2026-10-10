package com.diid.stayflow.authentication.application.port.outbound

/**
 * Supplies refresh secrets and OTP codes; adapters must use a cryptographically secure random generator.
 */
interface SecretGenerator {
    fun randomToken(): String

    fun randomCode(): String
}
