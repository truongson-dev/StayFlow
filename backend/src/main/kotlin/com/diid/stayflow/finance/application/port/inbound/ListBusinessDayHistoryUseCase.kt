package com.diid.stayflow.finance.application.port.inbound

import com.diid.stayflow.finance.application.query.BusinessDayHistoryQuery
import com.diid.stayflow.finance.application.result.BusinessDayHistoryResult

fun interface ListBusinessDayHistoryUseCase {
    fun execute(query: BusinessDayHistoryQuery): BusinessDayHistoryResult
}
