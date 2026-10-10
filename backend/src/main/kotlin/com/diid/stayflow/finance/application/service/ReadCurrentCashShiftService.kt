package com.diid.stayflow.finance.application.service

import com.diid.stayflow.finance.application.port.inbound.ReadCurrentCashShiftUseCase
import com.diid.stayflow.finance.application.port.outbound.FinanceUnitOfWork
import com.diid.stayflow.finance.application.query.FinanceScopeQuery
import com.diid.stayflow.finance.application.result.CurrentCashShiftResult
import com.diid.stayflow.finance.domain.model.FinancePermission
import com.diid.stayflow.finance.domain.port.outbound.CashShiftRepository

class ReadCurrentCashShiftService(
    private val work: FinanceUnitOfWork,
    private val access: FinanceAccess,
    private val shifts: CashShiftRepository,
    private val book: CashBook,
) : ReadCurrentCashShiftUseCase {
    override fun execute(query: FinanceScopeQuery) =
        financeOperation {
            work.execute {
                val scope = access.require(query.accommodationId, FinancePermission.SHIFT_READ)
                val open = shifts.findOpen(scope.id)
                CurrentCashShiftResult(
                    book.mode(scope.id).name,
                    book.businessDate(scope),
                    open?.result(book.tally(scope.id, open), book.cashDate(scope)),
                )
            }
        }
}
