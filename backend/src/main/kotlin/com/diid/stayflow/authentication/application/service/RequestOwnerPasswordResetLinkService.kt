package com.diid.stayflow.authentication.application.service

import com.diid.stayflow.authentication.application.port.inbound.RequestOwnerPasswordResetLinkUseCase
import com.diid.stayflow.authentication.application.port.outbound.CurrentIdentity
import com.diid.stayflow.authentication.application.port.outbound.SecretGenerator
import com.diid.stayflow.authentication.application.port.outbound.VerificationEmail
import com.diid.stayflow.authentication.domain.exception.IdentityAuthenticationException
import com.diid.stayflow.authentication.domain.exception.OtpCooldownException
import com.diid.stayflow.authentication.domain.model.ChallengePurpose
import com.diid.stayflow.authentication.domain.model.Subject
import com.diid.stayflow.authentication.domain.model.SubjectType
import com.diid.stayflow.authentication.domain.model.VerificationScope
import com.diid.stayflow.authentication.domain.port.outbound.AccountRepository
import com.diid.stayflow.authentication.domain.port.outbound.OtpChallengeRepository
import com.diid.stayflow.authentication.domain.service.OtpChallengePolicy
import java.time.Clock
import java.time.Duration

class RequestOwnerPasswordResetLinkService(
    private val current: CurrentIdentity,
    private val accounts: AccountRepository,
    private val challenges: OtpChallengeRepository,
    private val generator: SecretGenerator,
    private val links: OwnerPasswordResetLinks,
    private val policy: OtpChallengePolicy,
    private val email: VerificationEmail,
    private val transaction: AuthenticationTransaction,
    private val clock: Clock,
) : RequestOwnerPasswordResetLinkUseCase {
    override fun execute(ownerId: String) {
        transaction.execute {
            val actor = current.read() ?: throw IdentityAuthenticationException()
            if (actor.type != "ADMIN" || actor.accommodationId != null) throw IdentityAuthenticationException("AUTHENTICATION_FORBIDDEN")
            accounts.find(Subject(SubjectType.ADMIN, actor.id, null), true)?.requireActive() ?: throw IdentityAuthenticationException()
            val account =
                accounts.find(Subject(SubjectType.OWNER, ownerId, null), true)?.takeIf { it.active }
                    ?: throw IdentityAuthenticationException("AUTHENTICATION_ACCOUNT_NOT_FOUND")
            val now = clock.instant()
            val purpose = ChallengePurpose.PASSWORD_RESET_LINK
            val previous = challenges.latest(account.subject, purpose, VerificationScope.Account)
            if (previous != null && !previous.resendAllowed(now)) {
                val remaining = Duration.between(now, previous.resendAvailableAt)
                throw OtpCooldownException(previous.resendAvailableAt, remaining.seconds + if (remaining.nano > 0) 1 else 0)
            }
            email.checkAvailable()
            val token = generator.randomToken()
            val challenge =
                policy.issue(
                    links.identifier(token),
                    account,
                    purpose,
                    links.secretHash(token),
                    links.binding(account),
                    now,
                    VerificationScope.Account,
                )
            challenges.invalidate(account.subject, purpose, now)
            challenges.save(challenge)
            // The after-commit adapter queues delivery. The HTTP response contains neither token nor link.
            email.send(account.email, account.name, purpose, token, challenge.expiresAt)
        }
    }
}
