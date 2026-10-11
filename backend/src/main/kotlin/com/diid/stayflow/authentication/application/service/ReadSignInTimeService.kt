package com.diid.stayflow.authentication.application.service

import com.diid.stayflow.authentication.application.port.inbound.ReadSignInTimeUseCase
import com.diid.stayflow.authentication.domain.port.outbound.RefreshSessionRepository
import java.time.Instant

/**
 * Each refresh issues a new session row in the same family, so the sign-in time is the family's first issuance.
 * The session id comes from an access token that was already authenticated; an unknown id yields null.
 */
class ReadSignInTimeService(
    private val transaction: AuthenticationTransaction,
    private val sessions: RefreshSessionRepository,
) : ReadSignInTimeUseCase {
    override fun execute(sessionId: String): Instant? =
        transaction.execute {
            sessions.findById(sessionId)?.let { session -> sessions.familyStartedAt(session.familyId) ?: session.issuedAt }
        }
}
