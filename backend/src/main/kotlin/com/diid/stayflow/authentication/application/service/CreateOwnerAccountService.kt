package com.diid.stayflow.authentication.application.service

import com.diid.stayflow.authentication.application.command.CreateOwnerAccountCommand
import com.diid.stayflow.authentication.application.port.inbound.CreateOwnerAccountUseCase
import com.diid.stayflow.authentication.application.result.AccountProvisioningException
import com.diid.stayflow.authentication.application.result.CreatedOwnerAccount
import com.diid.stayflow.authentication.application.result.ProvisionedLogin
import com.diid.stayflow.authentication.domain.exception.IdentityAuthenticationException
import com.diid.stayflow.authentication.domain.model.OwnerRegistration
import com.diid.stayflow.authentication.domain.port.outbound.OwnerRegistrationRepository
import com.diid.stayflow.authentication.domain.service.CredentialPolicy
import java.time.Clock
import java.util.UUID

class CreateOwnerAccountService(
    private val provisioning: LoginIdentityProvisioning,
    private val registration: OwnerRegistrationRepository,
    private val policy: CredentialPolicy,
    private val work: AuthenticationTransaction,
    private val clock: Clock,
) : CreateOwnerAccountUseCase {
    override fun execute(input: CreateOwnerAccountCommand): CreatedOwnerAccount =
        try {
            policy.requireNewPassword(input.password)
            val email = policy.normalizeEmail(input.email)
            policy.requireNewAccountEmail(email)
            work.execute {
                val now = clock.instant()
                val login = provisioning.attach(email, input.password, now)
                val owner =
                    OwnerRegistration(
                        UUID.randomUUID().toString(),
                        input.name.trim(),
                        email,
                        input.phone?.trim()?.takeIf {
                            it.isNotEmpty()
                        },
                        login.identityId,
                        now,
                    )
                registration.create(owner)
                CreatedOwnerAccount(owner.id, ProvisionedLogin(login.usesExistingLogin))
            }
        } catch (failure: IdentityAuthenticationException) {
            throw AccountProvisioningException(if (failure.code == CredentialPolicy.INVALID_EMAIL) "INVALID_EMAIL" else "INVALID_INPUT")
        } catch (_: IllegalArgumentException) {
            throw AccountProvisioningException("INVALID_INPUT")
        }
}
