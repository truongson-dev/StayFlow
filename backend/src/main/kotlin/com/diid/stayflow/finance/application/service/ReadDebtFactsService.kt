package com.diid.stayflow.finance.application.service

import com.diid.stayflow.finance.application.port.inbound.ReadDebtFactsUseCase
import com.diid.stayflow.finance.application.port.outbound.FinanceUnitOfWork
import com.diid.stayflow.finance.application.query.FinanceScopeQuery
import com.diid.stayflow.finance.application.result.DebtFactsResult
import com.diid.stayflow.finance.domain.port.outbound.DebtRepository

class ReadDebtFactsService(
    private val work: FinanceUnitOfWork,
    private val access: FinanceAccess,
    private val debts: DebtRepository,
) : ReadDebtFactsUseCase {
    override fun execute(query: FinanceScopeQuery) =
        financeOperation {
            work.execute {
                val scope = access.system(query.accommodationId, null, write = false)
                DebtFactsResult(scope.id, scope.today, debts.outstanding(scope.id).map { it.result(scope.today) })
            }
        }
}
