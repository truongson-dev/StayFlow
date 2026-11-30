package com.diid.stayflow.support.application.port.inbound

import com.diid.stayflow.support.application.query.ListSupportInboxQuery
import com.diid.stayflow.support.application.result.SupportPage
import com.diid.stayflow.support.application.result.SupportTicketResult

interface ListSupportInboxUseCase {
    fun execute(input: ListSupportInboxQuery): SupportPage<SupportTicketResult>
}
