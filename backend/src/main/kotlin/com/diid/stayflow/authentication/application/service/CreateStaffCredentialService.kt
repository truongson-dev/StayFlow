package com.diid.stayflow.authentication.application.service

import com.diid.stayflow.authentication.application.command.CreateStaffCredentialCommand
import com.diid.stayflow.authentication.application.port.inbound.CreateStaffCredentialUseCase
import com.diid.stayflow.authentication.application.port.outbound.IdentityUnitOfWork
import com.diid.stayflow.authentication.application.port.outbound.StaffIdentityProfiles
import com.diid.stayflow.authentication.application.result.ProvisionedLogin
import com.diid.stayflow.authentication.application.result.StaffCredentialException
import com.diid.stayflow.authentication.domain.exception.IdentityAuthenticationException
import com.diid.stayflow.authentication.domain.model.Subject
import com.diid.stayflow.authentication.domain.model.SubjectType
import com.diid.stayflow.authentication.domain.port.outbound.LoginIdentityRepository
import com.diid.stayflow.authentication.domain.service.CredentialPolicy

class CreateStaffCredentialService(
    private val work: IdentityUnitOfWork,
    private val profiles: StaffIdentityProfiles,
    private val provisioning: LoginIdentityProvisioning,
    private val identities: LoginIdentityRepository,
    private val policy: CredentialPolicy,
) : CreateStaffCredentialUseCase {
    override fun execute(command: CreateStaffCredentialCommand) =
        work.execute {
            try {
                policy.requireNewPassword(command.password)
            } catch (failure: IdentityAuthenticationException) {
                throw StaffCredentialException(
                    "INVALID_PASSWORD",
                    "Password must contain 6 to 128 characters, including a letter and a digit",
                )
            }
            val profile = requireNotNull(profiles.find(command.accommodationId, staffId = command.staffId))
            identities.lockEmail(policy.normalizeEmail(profile.email))
            val login = provisioning.attach(policy.normalizeEmail(profile.email), command.password, command.now)
            identities.link(login.identityId, Subject(SubjectType.STAFF, command.staffId, command.accommodationId), command.now)
            ProvisionedLogin(login.usesExistingLogin)
        }
}
