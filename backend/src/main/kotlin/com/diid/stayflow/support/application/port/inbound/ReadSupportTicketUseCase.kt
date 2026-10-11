package com.diid.stayflow.support.application.port.inbound

import com.diid.stayflow.support.application.query.ReadSupportTicketQuery
import com.diid.stayflow.support.application.result.SupportTicketResult

interface ReadSupportTicketUseCase {
    fun execute(input: ReadSupportTicketQuery): SupportTicketResult
}
