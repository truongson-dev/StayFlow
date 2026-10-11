package com.diid.stayflow.agency.application.port.inbound

import com.diid.stayflow.agency.application.command.ChangeAgencyMemberStatusCommand
import com.diid.stayflow.agency.application.command.UpdateAgencyMemberCommand
import com.diid.stayflow.agency.application.result.AgencyMemberResult

interface ManageAgencyMemberAccountUseCase {
    fun update(command: UpdateAgencyMemberCommand): AgencyMemberResult

    fun status(command: ChangeAgencyMemberStatusCommand): AgencyMemberResult
}
