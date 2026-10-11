package com.diid.stayflow.finance.application.service

import com.diid.stayflow.finance.application.port.inbound.ListCashShiftsUseCase
import com.diid.stayflow.finance.application.port.outbound.FinanceUnitOfWork
import com.diid.stayflow.finance.application.query.ListCashShiftsQuery
import com.diid.stayflow.finance.domain.model.BusinessDateRange
import com.diid.stayflow.finance.domain.model.CashShiftFilter
import com.diid.stayflow.finance.domain.model.CashShiftStatus
import com.diid.stayflow.finance.domain.model.CashTally
import com.diid.stayflow.finance.domain.model.FinancePage
import com.diid.stayflow.finance.domain.model.FinancePermission
import com.diid.stayflow.finance.domain.model.parseEnum
import com.diid.stayflow.finance.domain.port.outbound.CashShiftRepository

class ListCashShiftsService(
    private val work: FinanceUnitOfWork,
    private val access: FinanceAccess,
    private val shifts: CashShiftRepository,
    private val book: CashBook,
) : ListCashShiftsUseCase {
    override fun execute(query: ListCashShiftsQuery) =
        financeOperation {
            work.execute {
                val scope = access.require(query.accommodationId, FinancePermission.SHIFT_READ)
                val filter =
                    CashShiftFilter(
                        query.status?.let { parseEnum(CashShiftStatus.entries, it, "status") },
                        BusinessDateRange(query.from, query.to),
                    )
                val slice = shifts.list(scope.id, filter, FinancePage(query.page, query.size))
                val tallies = book.tallies(scope.id, slice.items)
                val cashDate = book.cashDate(scope)
                slice.result { it.result(tallies[it.id] ?: CashTally.EMPTY, cashDate) }
            }
        }
}
