package com.diid.stayflow.authentication.application.service

import com.diid.stayflow.authentication.application.command.ResetPasswordByLinkCommand
import com.diid.stayflow.authentication.application.port.inbound.ResetPasswordByLinkUseCase
import com.diid.stayflow.authentication.application.port.outbound.PasswordHasher
import com.diid.stayflow.authentication.domain.exception.IdentityAuthenticationException
import com.diid.stayflow.authentication.domain.model.ChallengePurpose
import com.diid.stayflow.authentication.domain.model.SubjectType
import com.diid.stayflow.authentication.domain.port.outbound.AccountRepository
import com.diid.stayflow.authentication.domain.port.outbound.OtpChallengeRepository
import com.diid.stayflow.authentication.domain.service.CredentialPolicy
import java.time.Clock

class ResetPasswordByLinkService(
    private val accounts: AccountRepository,
    private val challenges: OtpChallengeRepository,
    private val rotation: CredentialRotation,
    private val links: OwnerPasswordResetLinks,
    private val passwords: PasswordHasher,
    private val policy: CredentialPolicy,
    private val transaction: AuthenticationTransaction,
    private val clock: Clock,
) : ResetPasswordByLinkUseCase {
    override fun execute(command: ResetPasswordByLinkCommand) {
        policy.requireNewPassword(command.password)
        val id = links.identifier(command.token)
        transaction.execute {
            val candidate = challenges.find(id) ?: invalid()
            if (candidate.subject.type != SubjectType.OWNER || candidate.purpose != ChallengePurpose.PASSWORD_RESET_LINK) invalid()
            // Serialize reset, resend, password changes and refresh on the same account, before locking the challenge.
            val account = accounts.find(candidate.subject, true)?.takeIf { it.isAvailable() } ?: invalid()
            val challenge = challenges.find(id, true) ?: invalid()
            val now = clock.instant()
            val attempt =
                challenge.attempt(
                    ChallengePurpose.PASSWORD_RESET_LINK,
                    links.secretMatches(command.token, challenge.secretHash),
                    links.bindingMatches(account, challenge.actionDigest),
                    now,
                )
            if (attempt.challenge != challenge) challenges.save(attempt.challenge)
            if (!attempt.accepted) invalid()
            rotation.change(account, passwords.passwordHash(command.password), now)
        }
    }

    private fun invalid(): Nothing = throw IdentityAuthenticationException("PASSWORD_RESET_LINK_INVALID")
}
