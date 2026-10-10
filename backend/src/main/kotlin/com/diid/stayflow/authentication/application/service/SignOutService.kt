package com.diid.stayflow.authentication.application.service

import com.diid.stayflow.authentication.application.command.SignOutCommand
import com.diid.stayflow.authentication.application.port.inbound.SignOutUseCase
import com.diid.stayflow.authentication.application.port.outbound.IdentityTokens
import com.diid.stayflow.authentication.application.result.SignedOutResult
import com.diid.stayflow.authentication.domain.exception.IdentityAuthenticationException
import com.diid.stayflow.authentication.domain.model.AccessGrant
import com.diid.stayflow.authentication.domain.port.outbound.AccountRepository
import com.diid.stayflow.authentication.domain.port.outbound.RefreshSessionRepository
import java.time.Clock

/**
 * Revokes the current human sign-in family. Duty state belongs to Staff and is unchanged.
 */
class SignOutService(
    private val transaction: AuthenticationTransaction,
    private val accounts: AccountRepository,
    private val sessions: RefreshSessionRepository,
    private val tokens: IdentityTokens,
    private val clock: Clock,
) : SignOutUseCase {
    override fun execute(command: SignOutCommand): SignedOutResult =
        transaction.execute {
            val grant =
                tokens.readAccess(command.accessToken).requireUnexpired(clock.instant()) as? AccessGrant
                    ?: throw IdentityAuthenticationException()
            val account = accounts.find(grant.subject, lock = true)?.requireActive() ?: throw IdentityAuthenticationException()
            val session = sessions.findById(grant.sessionId) ?: throw IdentityAuthenticationException()
            session.requireOwnedBy(account.subject).requireAccess(grant, clock.instant())
            sessions.revokeFamily(session.familyId, clock.instant())
            SignedOutResult
        }
}
