package com.diid.stayflow.agency.application.port.inbound

import com.diid.stayflow.agency.application.command.ChangeAgencyMemberCommand

interface ChangeAgencyMemberUseCase {
    fun execute(command: ChangeAgencyMemberCommand)
}
