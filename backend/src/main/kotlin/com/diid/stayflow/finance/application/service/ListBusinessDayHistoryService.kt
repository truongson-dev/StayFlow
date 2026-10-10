package com.diid.stayflow.finance.application.service

import com.diid.stayflow.finance.application.port.inbound.ListBusinessDayHistoryUseCase
import com.diid.stayflow.finance.application.port.outbound.FinanceUnitOfWork
import com.diid.stayflow.finance.application.query.BusinessDayHistoryQuery
import com.diid.stayflow.finance.application.result.BusinessDayHistoryResult
import com.diid.stayflow.finance.domain.exception.invalid
import com.diid.stayflow.finance.domain.port.outbound.BusinessDayRepository

class ListBusinessDayHistoryService(
    private val work: FinanceUnitOfWork,
    private val access: FinanceAccess,
    private val days: BusinessDayRepository,
) : ListBusinessDayHistoryUseCase {
    override fun execute(query: BusinessDayHistoryQuery): BusinessDayHistoryResult =
        financeOperation {
            work.execute {
                val scope = access.require(query.accommodationId, "finance.business_day.read")
                if (query.size !in 1..100) invalid("History size must be between 1 and 100", params = mapOf("field" to "size"))
                val rows = days.closedBefore(scope.id, query.before, query.size + 1)
                val page = rows.take(query.size)
                BusinessDayHistoryResult(page.map { it.result() }, if (rows.size > query.size) page.last().date else null)
            }
        }
}
