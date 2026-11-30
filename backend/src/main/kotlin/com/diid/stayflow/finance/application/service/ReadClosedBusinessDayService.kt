package com.diid.stayflow.finance.application.service

import com.diid.stayflow.finance.application.port.inbound.ReadClosedBusinessDayUseCase
import com.diid.stayflow.finance.application.port.outbound.FinanceUnitOfWork
import com.diid.stayflow.finance.application.query.ClosedBusinessDayQuery
import com.diid.stayflow.finance.application.result.BusinessDayResult
import com.diid.stayflow.finance.domain.exception.missing
import com.diid.stayflow.finance.domain.port.outbound.BusinessDayRepository

class ReadClosedBusinessDayService(
    private val work: FinanceUnitOfWork,
    private val access: FinanceAccess,
    private val days: BusinessDayRepository,
) : ReadClosedBusinessDayUseCase {
    override fun execute(query: ClosedBusinessDayQuery): BusinessDayResult =
        financeOperation {
            work.execute {
                val scope = access.require(query.accommodationId, "finance.business_day.read")
                val day = days.find(scope.id, query.date)?.takeIf { it.closedAt != null } ?: missing("Closed business day not found")
                day.result()
            }
        }
}
