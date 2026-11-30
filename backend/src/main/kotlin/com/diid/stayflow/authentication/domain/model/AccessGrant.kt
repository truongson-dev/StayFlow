package com.diid.stayflow.authentication.domain.model

import java.time.Instant

/** Session-backed Owner/Staff access claims, issued and verified by Authentication. */
data class AccessGrant(
    val sessionId: String,
    val subject: Subject,
    override val expiresAt: Instant,
) : VerifiedAccessGrant {
    init {
        require(sessionId.isNotBlank()) { "Access grant needs a session reference" }
        require(subject.type != SubjectType.GUEST) { "Guest access does not use an Authentication session" }
    }
}
