package com.diid.stayflow.authentication.domain.model

import com.diid.stayflow.authentication.domain.exception.IdentityAuthenticationException
import java.time.Instant

/** Verified API identity; human sessions and reservation access have different lifecycles. */
sealed interface VerifiedAccessGrant {
    val expiresAt: Instant

    fun requireUnexpired(now: Instant): VerifiedAccessGrant {
        if (!expiresAt.isAfter(now)) throw IdentityAuthenticationException()
        return this
    }
}
