package com.diid.stayflow.support.application.port.inbound

import com.diid.stayflow.support.application.query.ListSupportTicketsQuery
import com.diid.stayflow.support.application.result.SupportPage
import com.diid.stayflow.support.application.result.SupportTicketResult

interface ListSupportTicketsUseCase {
    fun execute(input: ListSupportTicketsQuery): SupportPage<SupportTicketResult>
}
