package com.diid.stayflow.authentication.domain.model

import com.diid.stayflow.authentication.domain.exception.IdentityAuthenticationException
import java.time.Duration
import java.time.Instant

/** A device credential, distinct from a human refresh session. Its transport lifetime never grants stay access. */
data class GuestDeviceSession(
    val id: String,
    val tokenHash: String,
    val reservationId: String,
    val accommodationId: String,
    val origin: String,
    val tokenIssuedAt: Instant?,
    val tokenExpiresAt: Instant,
    val expiresAt: Instant,
    val createdAt: Instant,
    val revokedAt: Instant? = null,
) {
    init {
        require(listOf(id, tokenHash, reservationId, accommodationId, origin).all(String::isNotBlank))
        require(expiresAt.isAfter(createdAt))
    }

    fun requireUsable(
        expectedOrigin: String,
        now: Instant,
    ) {
        if (origin != expectedOrigin || revokedAt != null || now.isBefore(createdAt) || !expiresAt.isAfter(now)) {
            throw IdentityAuthenticationException()
        }
    }

    companion object {
        /** Browser persistence cap only; every request still checks actual checkout, admission and accommodation state. */
        val LIFETIME: Duration = Duration.ofDays(400)
    }
}
