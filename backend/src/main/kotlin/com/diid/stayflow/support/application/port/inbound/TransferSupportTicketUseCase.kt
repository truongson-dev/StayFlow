package com.diid.stayflow.support.application.port.inbound

import com.diid.stayflow.support.application.command.TransferSupportTicketCommand
import com.diid.stayflow.support.application.result.SupportTicketResult

interface TransferSupportTicketUseCase {
    fun execute(input: TransferSupportTicketCommand): SupportTicketResult
}
