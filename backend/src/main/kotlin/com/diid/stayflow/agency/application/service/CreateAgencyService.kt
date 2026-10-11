package com.diid.stayflow.agency.application.service

import com.diid.stayflow.agency.application.command.CreateAgencyCommand
import com.diid.stayflow.agency.application.port.inbound.CreateAgencyUseCase
import com.diid.stayflow.agency.application.port.outbound.AgencyCapability
import com.diid.stayflow.agency.application.port.outbound.AgencyCredentials
import com.diid.stayflow.agency.application.port.outbound.AgencyMail
import com.diid.stayflow.agency.application.port.outbound.AgencyMailContact
import com.diid.stayflow.agency.application.port.outbound.AgencyUnitOfWork
import com.diid.stayflow.agency.application.service.mapper.toResult
import com.diid.stayflow.agency.domain.exception.conflict
import com.diid.stayflow.agency.domain.model.AgencyAccount
import com.diid.stayflow.agency.domain.model.AgencyMembership
import com.diid.stayflow.agency.domain.model.AgencyOrganization
import com.diid.stayflow.agency.domain.port.outbound.AgencyAccountRepository
import com.diid.stayflow.agency.domain.port.outbound.AgencyWorkspaceRepository
import java.time.Clock
import java.util.UUID

class CreateAgencyService(
    private val work: AgencyUnitOfWork,
    private val access: AgencyAccess,
    private val accounts: AgencyAccountRepository,
    private val clock: Clock,
    private val credentials: AgencyCredentials,
    private val workspace: AgencyWorkspaceRepository,
    private val mail: AgencyMail,
) : CreateAgencyUseCase {
    override fun execute(input: CreateAgencyCommand) =
        work.execute {
            access.manage(AgencyCapability.CREATE)
            val account = AgencyAccount.register(UUID.randomUUID().toString(), input.email, input.name, input.phone, clock.instant())
            if (accounts.findByEmail(account.email) != null) conflict("Email already belongs to an agency", "AGENCY_EMAIL_EXISTS")
            credentials.prepareLocks(emptyList(), listOf(account.email))
            val created = accounts.create(account)
            val usesExistingLogin = credentials.create(created.id, created.email, input.password)
            val organization =
                AgencyOrganization(
                    UUID.randomUUID().toString(),
                    input.name.trim(),
                    true,
                    created.createdAt,
                    created.updatedAt,
                    created.email,
                    created.phone,
                )
            workspace.create(
                organization,
                AgencyMembership(UUID.randomUUID().toString(), organization.id, created.id, true, created.createdAt),
            )
            access.initialize(created.id)
            mail.accountCreated(AgencyMailContact(created.name, created.email), organization.name, null, usesExistingLogin)
            organization.toResult().copy(usesExistingLogin = usesExistingLogin)
        }
}
