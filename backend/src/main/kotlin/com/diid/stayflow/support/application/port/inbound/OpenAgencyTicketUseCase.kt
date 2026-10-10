package com.diid.stayflow.support.application.port.inbound

import com.diid.stayflow.support.application.command.OpenAgencyTicketCommand
import com.diid.stayflow.support.application.result.SupportTicketResult

interface OpenAgencyTicketUseCase {
    fun execute(input: OpenAgencyTicketCommand): SupportTicketResult
}
