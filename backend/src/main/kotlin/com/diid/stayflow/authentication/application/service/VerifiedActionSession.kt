package com.diid.stayflow.authentication.application.service

import com.diid.stayflow.authentication.application.port.outbound.CurrentIdentity
import com.diid.stayflow.authentication.application.result.ActionVerificationException
import com.diid.stayflow.authentication.domain.exception.IdentityAuthenticationException
import com.diid.stayflow.authentication.domain.model.RefreshSession
import com.diid.stayflow.authentication.domain.model.Subject
import com.diid.stayflow.authentication.domain.port.outbound.AccountRepository
import com.diid.stayflow.authentication.domain.port.outbound.RefreshSessionRepository
import java.time.Clock

/**
 * Resolves the caller's live refresh session for once-per-login action verification.
 * Each action keeps its own material prefix so a challenge issued for one action never verifies another.
 * Account -> session lock order matches refresh and logout.
 */
abstract class VerifiedActionSession(
    private val current: CurrentIdentity,
    private val accounts: AccountRepository,
    private val sessions: RefreshSessionRepository,
    private val clock: Clock,
    private val prefix: String,
) {
    fun requireCurrent(subject: Subject): RefreshSession =
        try {
            val identity = current.read() ?: throw ActionVerificationException("UNAUTHENTICATED")
            if (identity.type != subject.type.name || identity.id != subject.id || identity.accommodationId != subject.accommodationId) {
                throw ActionVerificationException("UNAUTHENTICATED")
            }
            accounts.find(subject, lock = true)?.requireActive() ?: throw ActionVerificationException("UNAUTHENTICATED")
            val candidate = identity.sessionId?.let(sessions::findById) ?: throw ActionVerificationException("UNAUTHENTICATED")
            candidate.requireOwnedBy(subject)
            sessions.currentInFamily(candidate.familyId, lock = true)?.requireOwnedBy(subject)?.requireUsable(clock.instant())
                ?: throw ActionVerificationException("UNAUTHENTICATED")
        } catch (failure: IdentityAuthenticationException) {
            throw ActionVerificationException(failure.code)
        }

    fun material(
        session: RefreshSession,
        action: String,
    ) = "$prefix:${session.familyId.length}:${session.familyId}:$action"
}
