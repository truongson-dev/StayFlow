package com.diid.stayflow.authentication.application.service

import com.diid.stayflow.authentication.application.command.CreateAgencyCredentialCommand
import com.diid.stayflow.authentication.application.port.inbound.CreateAgencyCredentialUseCase
import com.diid.stayflow.authentication.application.result.AccountProvisioningException
import com.diid.stayflow.authentication.application.result.ProvisionedLogin
import com.diid.stayflow.authentication.domain.exception.IdentityAuthenticationException
import com.diid.stayflow.authentication.domain.model.Subject
import com.diid.stayflow.authentication.domain.model.SubjectType
import com.diid.stayflow.authentication.domain.port.outbound.LoginIdentityRepository
import com.diid.stayflow.authentication.domain.service.CredentialPolicy
import java.time.Clock

class CreateAgencyCredentialService(
    private val provisioning: LoginIdentityProvisioning,
    private val identities: LoginIdentityRepository,
    private val policy: CredentialPolicy,
    private val work: AuthenticationTransaction,
    private val clock: Clock,
) : CreateAgencyCredentialUseCase {
    override fun execute(command: CreateAgencyCredentialCommand): ProvisionedLogin =
        try {
            policy.requireNewPassword(command.password)
            val email = policy.normalizeEmail(command.email)
            work.execute {
                val now = clock.instant()
                val login = provisioning.attach(email, command.password, now)
                identities.link(login.identityId, Subject(SubjectType.AGENCY, command.agencyId, null), now)
                ProvisionedLogin(login.usesExistingLogin)
            }
        } catch (_: IdentityAuthenticationException) {
            throw AccountProvisioningException("INVALID_INPUT")
        }
}
