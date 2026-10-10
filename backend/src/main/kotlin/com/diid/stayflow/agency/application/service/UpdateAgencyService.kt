package com.diid.stayflow.agency.application.service

import com.diid.stayflow.agency.application.command.UpdateAgencyCommand
import com.diid.stayflow.agency.application.port.inbound.UpdateAgencyUseCase
import com.diid.stayflow.agency.application.port.outbound.AgencyCapability
import com.diid.stayflow.agency.application.port.outbound.AgencyUnitOfWork
import com.diid.stayflow.agency.application.service.mapper.toResult
import com.diid.stayflow.agency.domain.exception.missing
import com.diid.stayflow.agency.domain.port.outbound.AgencyWorkspaceRepository
import java.time.Clock

class UpdateAgencyService(
    private val work: AgencyUnitOfWork,
    private val access: AgencyAccess,
    private val workspace: AgencyWorkspaceRepository,
    private val clock: Clock,
) : UpdateAgencyUseCase {
    override fun execute(input: UpdateAgencyCommand) =
        work.execute {
            access.manage(AgencyCapability.UPDATE)
            val organization = workspace.organization(input.id, true) ?: missing()
            val updated = organization.updateProfile(input.name, input.email, input.phone, clock.instant())
            workspace.saveOrganization(updated)
            updated.toResult()
        }
}
