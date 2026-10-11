package com.diid.stayflow.finance.application.service

import com.diid.stayflow.finance.application.port.inbound.ReadCashShiftClosersOnDutyUseCase
import com.diid.stayflow.finance.application.port.outbound.FinanceCloserDirectory
import com.diid.stayflow.finance.application.port.outbound.FinanceUnitOfWork
import com.diid.stayflow.finance.application.query.FinanceScopeQuery
import com.diid.stayflow.finance.application.result.CashShiftCloserResult
import com.diid.stayflow.finance.domain.model.FinancePermission

class ReadCashShiftClosersOnDutyService(
    private val work: FinanceUnitOfWork,
    private val access: FinanceAccess,
    private val closers: FinanceCloserDirectory,
) : ReadCashShiftClosersOnDutyUseCase {
    override fun execute(query: FinanceScopeQuery) =
        financeOperation {
            work.execute {
                val scope = access.require(query.accommodationId, FinancePermission.SHIFT_READ)
                closers.onDuty(scope.id, scope.now).map { CashShiftCloserResult(it.staffId, it.expectedEndAt) }
            }
        }
}
