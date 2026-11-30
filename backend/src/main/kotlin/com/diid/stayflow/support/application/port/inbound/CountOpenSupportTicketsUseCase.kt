package com.diid.stayflow.support.application.port.inbound

import com.diid.stayflow.support.application.query.CountOpenSupportTicketsQuery
import com.diid.stayflow.support.application.result.SupportOpenCountResult

interface CountOpenSupportTicketsUseCase {
    fun execute(input: CountOpenSupportTicketsQuery): SupportOpenCountResult
}
