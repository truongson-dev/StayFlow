package com.diid.stayflow.support.application.port.inbound

import com.diid.stayflow.support.application.command.OpenSupportTicketCommand
import com.diid.stayflow.support.application.result.SupportTicketResult

interface OpenSupportTicketUseCase {
    fun execute(input: OpenSupportTicketCommand): SupportTicketResult
}
