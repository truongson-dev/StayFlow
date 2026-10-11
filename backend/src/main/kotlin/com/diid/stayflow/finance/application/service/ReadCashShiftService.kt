package com.diid.stayflow.finance.application.service

import com.diid.stayflow.finance.application.port.inbound.ReadCashShiftUseCase
import com.diid.stayflow.finance.application.port.outbound.FinanceUnitOfWork
import com.diid.stayflow.finance.application.query.CashShiftQuery
import com.diid.stayflow.finance.domain.exception.missing
import com.diid.stayflow.finance.domain.model.FinancePermission
import com.diid.stayflow.finance.domain.port.outbound.CashShiftRepository

class ReadCashShiftService(
    private val work: FinanceUnitOfWork,
    private val access: FinanceAccess,
    private val shifts: CashShiftRepository,
    private val book: CashBook,
) : ReadCashShiftUseCase {
    override fun execute(query: CashShiftQuery) =
        financeOperation {
            work.execute {
                val scope = access.require(query.accommodationId, FinancePermission.SHIFT_READ)
                val shift = shifts.find(scope.id, query.shiftId) ?: missing("Cash shift not found")
                shift.result(book.tally(scope.id, shift), book.cashDate(scope))
            }
        }
}
