package com.diid.stayflow.support.application.port.inbound

import com.diid.stayflow.support.application.command.ReplySupportTicketCommand
import com.diid.stayflow.support.application.result.SupportMessageResult

interface ReplySupportTicketUseCase {
    fun execute(input: ReplySupportTicketCommand): SupportMessageResult
}
