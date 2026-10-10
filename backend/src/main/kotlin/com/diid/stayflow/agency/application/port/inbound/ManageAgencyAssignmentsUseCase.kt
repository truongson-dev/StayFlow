package com.diid.stayflow.agency.application.port.inbound

import com.diid.stayflow.agency.application.command.AssignAgencyClientCommand
import com.diid.stayflow.agency.application.result.AgencyClientAssignmentResult

interface ManageAgencyAssignmentsUseCase {
    fun list(
        kind: String,
        targetId: String,
    ): List<AgencyClientAssignmentResult>

    fun assign(command: AssignAgencyClientCommand): List<AgencyClientAssignmentResult>
}
