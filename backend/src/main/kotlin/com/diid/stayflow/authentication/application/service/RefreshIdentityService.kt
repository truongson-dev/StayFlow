package com.diid.stayflow.authentication.application.service

import com.diid.stayflow.authentication.application.command.RefreshIdentityCommand
import com.diid.stayflow.authentication.application.port.inbound.RefreshIdentityUseCase
import com.diid.stayflow.authentication.application.port.outbound.SecretDigester
import com.diid.stayflow.authentication.application.result.TokenResult
import com.diid.stayflow.authentication.domain.exception.IdentityAuthenticationException
import com.diid.stayflow.authentication.domain.model.RefreshCredential
import com.diid.stayflow.authentication.domain.port.outbound.AccountRepository
import com.diid.stayflow.authentication.domain.port.outbound.RefreshSessionRepository
import com.diid.stayflow.authentication.domain.service.AdminNetworkPolicy
import java.time.Clock

/**
 * A refresh token can be exchanged only once; its replacement stays in the same sign-in group.
 * Reuse with the correct secret revokes that group, limiting damage from a stolen token. A wrong secret is simply rejected.
 * An Admin session refreshes only from the admin network.
 */
class RefreshIdentityService(
    private val transaction: AuthenticationTransaction,
    private val accounts: AccountRepository,
    private val sessions: RefreshSessionRepository,
    private val issuer: SessionIssuer,
    private val digester: SecretDigester,
    private val clock: Clock,
    private val adminNetwork: AdminNetworkPolicy,
) : RefreshIdentityUseCase {
    override fun execute(command: RefreshIdentityCommand): TokenResult =
        transaction.execute {
            val credential = RefreshCredential.parse(command.refreshToken)
            val candidate = sessions.findByJti(credential.jti) ?: throw IdentityAuthenticationException()
            val account = accounts.find(candidate.subject, lock = true)?.requireActive() ?: throw IdentityAuthenticationException()
            adminNetwork.require(account.subject.type, command.viaAdminNetwork)
            val session =
                sessions.findByJti(credential.jti, lock = true)?.requireOwnedBy(account.subject)
                    ?: throw IdentityAuthenticationException()
            if (!digester.matchesDigest(credential.secret, session.tokenHash)) throw IdentityAuthenticationException()
            val now = clock.instant()
            if (session.isReplay()) {
                sessions.revokeFamily(session.familyId, now)
                throw IdentityAuthenticationException()
            }
            session.requireUsable(now)
            val issued =
                issuer.issue(
                    account,
                    now,
                    session.familyId,
                    session.revokePermissionsVerifiedAt,
                    session.roomActivationVerifiedAt,
                )
            sessions.save(session.rotate(issued.session.refreshJti, now))
            issued.result
        }
}
