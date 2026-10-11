package com.diid.stayflow.agency.application.port.inbound

import com.diid.stayflow.agency.application.command.CreateAgencyMemberCommand
import com.diid.stayflow.agency.application.result.AgencyMemberResult

fun interface CreateAgencyMemberUseCase {
    fun execute(command: CreateAgencyMemberCommand): AgencyMemberResult
}
