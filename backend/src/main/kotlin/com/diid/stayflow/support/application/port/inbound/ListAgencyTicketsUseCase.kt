package com.diid.stayflow.support.application.port.inbound

import com.diid.stayflow.support.application.query.ListAgencyTicketsQuery
import com.diid.stayflow.support.application.result.SupportPage
import com.diid.stayflow.support.application.result.SupportTicketResult

interface ListAgencyTicketsUseCase {
    fun execute(input: ListAgencyTicketsQuery): SupportPage<SupportTicketResult>
}
