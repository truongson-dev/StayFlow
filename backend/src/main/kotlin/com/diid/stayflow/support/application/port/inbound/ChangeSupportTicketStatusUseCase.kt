package com.diid.stayflow.support.application.port.inbound

import com.diid.stayflow.support.application.command.ChangeSupportTicketStatusCommand
import com.diid.stayflow.support.application.result.SupportTicketResult

interface ChangeSupportTicketStatusUseCase {
    fun execute(input: ChangeSupportTicketStatusCommand): SupportTicketResult
}
