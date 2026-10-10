package com.diid.stayflow.authentication.application.service

import com.diid.stayflow.authentication.application.command.ChangeLoginEmailCommand
import com.diid.stayflow.authentication.application.port.inbound.ChangeLoginEmailUseCase
import com.diid.stayflow.authentication.application.port.outbound.AccountSecurityMail
import com.diid.stayflow.authentication.application.result.AccountProvisioningException
import com.diid.stayflow.authentication.domain.exception.IdentityAuthenticationException
import com.diid.stayflow.authentication.domain.exception.LoginEmailTakenException
import com.diid.stayflow.authentication.domain.model.LoginIdentity
import com.diid.stayflow.authentication.domain.model.LoginIdentityLock
import com.diid.stayflow.authentication.domain.model.Subject
import com.diid.stayflow.authentication.domain.model.SubjectType
import com.diid.stayflow.authentication.domain.port.outbound.LoginIdentityRepository
import com.diid.stayflow.authentication.domain.service.CredentialPolicy
import java.time.Clock
import java.util.UUID

/**
 * A changed email moves only that account to a login of the new email, with the password it already had, so the
 * person's other roles on the old email are untouched. An email that already signs in is refused: unlike a newly created
 * account, which links to the login its email has, a moved account would silently swap the password it signs in with.
 */
class ChangeLoginEmailService(
    private val identities: LoginIdentityRepository,
    private val policy: CredentialPolicy,
    private val mail: AccountSecurityMail,
    private val work: AuthenticationTransaction,
    private val clock: Clock,
) : ChangeLoginEmailUseCase {
    override fun execute(command: ChangeLoginEmailCommand) {
        try {
            val type = SubjectType.entries.find { it.name == command.accountType }
            require(type == SubjectType.STAFF || type == SubjectType.AGENCY)
            val subject = Subject(type, command.accountId, command.accommodationId)
            val email = policy.normalizeEmail(command.email)
            work.execute {
                if (identities.lockAccounts(listOf(subject), listOf(email)) == LoginIdentityLock.STATE_CHANGED) {
                    throw IdentityAuthenticationException()
                }
                val current = identities.findBySubject(subject, lock = true) ?: throw IdentityAuthenticationException()
                if (current.email != email) {
                    val now = clock.instant()
                    val moved = LoginIdentity(UUID.randomUUID().toString(), email, current.passwordHash)
                    identities.create(moved, now)
                    identities.move(subject, moved.id, now)
                    if (identities.subjects(current.id).isEmpty()) identities.delete(current.id)
                    mail.loginEmailChanged(current.email, email, null)
                }
            }
        } catch (_: IdentityAuthenticationException) {
            throw AccountProvisioningException("INVALID_INPUT")
        } catch (_: IllegalArgumentException) {
            throw AccountProvisioningException("INVALID_INPUT")
        } catch (_: LoginEmailTakenException) {
            throw AccountProvisioningException("ACCOUNT_CONFLICT")
        }
    }
}
