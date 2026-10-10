package com.diid.stayflow.authentication.application.service

import com.diid.stayflow.authentication.application.port.outbound.IdentityTokens
import com.diid.stayflow.authentication.application.port.outbound.SecretDigester
import com.diid.stayflow.authentication.application.port.outbound.SecretGenerator
import com.diid.stayflow.authentication.application.result.TokenResult
import com.diid.stayflow.authentication.domain.model.Account
import com.diid.stayflow.authentication.domain.model.RefreshCredential
import com.diid.stayflow.authentication.domain.model.RefreshSession
import com.diid.stayflow.authentication.domain.port.outbound.RefreshSessionRepository
import com.diid.stayflow.authentication.domain.service.SessionPolicy
import java.time.Instant
import java.util.UUID

/**
 * Creates a secret, applies policy, stores the session and signs access within the caller's transaction.
 * Refresh links the new session to its predecessor; signing or storage failure must roll back the issuance.
 */
class SessionIssuer(
    private val sessions: RefreshSessionRepository,
    private val generator: SecretGenerator,
    private val digester: SecretDigester,
    private val tokens: IdentityTokens,
    private val policy: SessionPolicy,
) {
    /** Internal result used to link the predecessor in the same transaction; this is not a public response model. */
    data class IssuedSession(
        val session: RefreshSession,
        val result: TokenResult,
    )

    fun issue(
        account: Account,
        now: Instant,
        familyId: String = UUID.randomUUID().toString(),
        revokePermissionsVerifiedAt: Instant? = null,
        roomActivationVerifiedAt: Instant? = null,
    ): IssuedSession {
        val credential = RefreshCredential(UUID.randomUUID().toString(), generator.randomToken())
        val fresh =
            policy.issue(
                account,
                UUID.randomUUID().toString(),
                credential.jti,
                familyId,
                digester.digest(credential.secret),
                now,
            )
        val inherited = revokePermissionsVerifiedAt?.let { fresh.withRevokePermissionsVerification(it, now) } ?: fresh
        val session = roomActivationVerifiedAt?.let { inherited.withRoomActivationVerification(it, now) } ?: inherited
        sessions.save(session)
        val grant = policy.accessGrant(session, now)
        return IssuedSession(
            session,
            TokenResult(
                tokens.issueAccess(
                    grant,
                ),
                credential.encoded(),
                grant.expiresAt,
            ),
        )
    }
}
