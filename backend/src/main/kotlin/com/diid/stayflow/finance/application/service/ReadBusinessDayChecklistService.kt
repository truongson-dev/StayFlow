package com.diid.stayflow.finance.application.service

import com.diid.stayflow.finance.application.port.inbound.ReadBusinessDayChecklistUseCase
import com.diid.stayflow.finance.application.port.outbound.FinanceUnitOfWork
import com.diid.stayflow.finance.application.query.FinanceScopeQuery
import com.diid.stayflow.finance.application.result.BusinessDayChecklistResult
import com.diid.stayflow.finance.application.result.BusinessDayIssueResult

class ReadBusinessDayChecklistService(
    private val work: FinanceUnitOfWork,
    private val access: FinanceAccess,
    private val days: BusinessDays,
    private val checklist: BusinessDayChecklist,
) : ReadBusinessDayChecklistUseCase {
    override fun execute(query: FinanceScopeQuery): BusinessDayChecklistResult =
        financeOperation {
            work.execute {
                val scope = access.require(query.accommodationId, "finance.business_day.read")
                val date = days.date(scope)
                BusinessDayChecklistResult(
                    date,
                    days.latestClosableDate(scope),
                    days.closableFrom(scope, date),
                    checklist.read(scope, date).map { BusinessDayIssueResult(it.kind, it.referenceId, it.label) },
                    scope.accommodation.native,
                )
            }
        }
}
