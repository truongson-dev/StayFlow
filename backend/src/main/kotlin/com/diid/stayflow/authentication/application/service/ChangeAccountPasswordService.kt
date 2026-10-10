package com.diid.stayflow.authentication.application.service

import com.diid.stayflow.authentication.application.command.ChangeAccountPasswordCommand
import com.diid.stayflow.authentication.application.port.inbound.ChangeAccountPasswordUseCase
import com.diid.stayflow.authentication.application.port.outbound.CurrentIdentity
import com.diid.stayflow.authentication.application.port.outbound.PasswordHasher
import com.diid.stayflow.authentication.domain.exception.IdentityAuthenticationException
import com.diid.stayflow.authentication.domain.model.Subject
import com.diid.stayflow.authentication.domain.model.SubjectType
import com.diid.stayflow.authentication.domain.port.outbound.AccountRepository
import com.diid.stayflow.authentication.domain.service.CredentialPolicy
import java.time.Clock

class ChangeAccountPasswordService(
    private val current: CurrentIdentity,
    private val accounts: AccountRepository,
    private val rotation: CredentialRotation,
    private val passwords: PasswordHasher,
    private val policy: CredentialPolicy,
    private val work: AuthenticationTransaction,
    private val clock: Clock,
) : ChangeAccountPasswordUseCase {
    override fun execute(input: ChangeAccountPasswordCommand) {
        policy.requireNewPassword(input.newPassword)
        policy.requireSignInPassword(input.currentPassword)
        work.execute {
            val actor = current.read() ?: throw IdentityAuthenticationException()
            val type =
                SubjectType.entries.find {
                    it.name == actor.type &&
                        it in setOf(SubjectType.OWNER, SubjectType.AGENCY, SubjectType.ADMIN, SubjectType.STAFF)
                }
                    ?: throw IdentityAuthenticationException("INVALID_INPUT")
            val subject = Subject(type, actor.id, actor.accommodationId)
            val account = accounts.find(subject, true)?.requireActive() ?: throw IdentityAuthenticationException()
            if (!passwords.passwordMatches(input.currentPassword, account.passwordHash)) throw IdentityAuthenticationException()
            val now = clock.instant()
            rotation.change(account, passwords.passwordHash(input.newPassword), now)
        }
    }
}
