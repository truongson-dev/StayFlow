package com.diid.stayflow.finance.application.port.inbound

import com.diid.stayflow.finance.application.query.ClosedBusinessDayQuery
import com.diid.stayflow.finance.application.result.BusinessDayResult

fun interface ReadClosedBusinessDayUseCase {
    fun execute(query: ClosedBusinessDayQuery): BusinessDayResult
}
