package com.diid.stayflow.support.application.port.inbound

import com.diid.stayflow.support.application.query.ListTrialRequestsQuery
import com.diid.stayflow.support.application.result.TrialRequestPage

interface ListTrialRequestsUseCase {
    fun execute(input: ListTrialRequestsQuery): TrialRequestPage
}
