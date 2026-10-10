package com.diid.stayflow.authentication.domain.model

import com.diid.stayflow.authentication.domain.exception.IdentityAuthenticationException

/**
 * Separates the session lookup ID from the secret that must match its stored hash; a jti alone is not proof of identity.
 */
data class RefreshCredential(
    val jti: String,
    val secret: String,
) {
    init {
        require(jti.isNotBlank() && secret.isNotBlank() && '.' !in jti && '.' !in secret)
    }

    fun encoded(): String = "$jti.$secret"

    companion object {
        fun parse(value: String): RefreshCredential {
            val parts = value.split('.')
            if (value.length > 512 || parts.size != 2 || parts.any(String::isBlank)) throw IdentityAuthenticationException()
            return RefreshCredential(parts[0], parts[1])
        }
    }
}
