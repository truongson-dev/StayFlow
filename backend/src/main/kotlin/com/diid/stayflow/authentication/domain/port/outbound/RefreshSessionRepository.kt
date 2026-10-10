package com.diid.stayflow.authentication.domain.port.outbound

import com.diid.stayflow.authentication.domain.model.RefreshSession
import com.diid.stayflow.authentication.domain.model.Subject
import java.time.Instant

/**
 * Stores each refresh token issuance and revokes sessions by account or token family.
 * Adapters handle storage and locks; domain/application code decides whether a token is usable or replayed.
 */
interface RefreshSessionRepository {
    fun findByJti(
        jti: String,
        lock: Boolean = false,
    ): RefreshSession?

    fun findById(id: String): RefreshSession?

    /** The current, non-revoked token of a sign-in family, after serialized rotation. */
    fun currentInFamily(
        familyId: String,
        lock: Boolean = false,
    ): RefreshSession?

    fun save(session: RefreshSession)

    /** When the sign-in that started this token family happened: the issuance of its first token. */
    fun familyStartedAt(familyId: String): Instant?

    fun revokeFamily(
        familyId: String,
        now: Instant,
    )

    fun revokeSubject(
        subject: Subject,
        now: Instant,
    )
}
