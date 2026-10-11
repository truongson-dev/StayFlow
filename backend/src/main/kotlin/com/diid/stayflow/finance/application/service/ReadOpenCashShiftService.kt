package com.diid.stayflow.finance.application.service

import com.diid.stayflow.finance.application.port.inbound.ReadOpenCashShiftUseCase
import com.diid.stayflow.finance.application.port.outbound.FinanceUnitOfWork
import com.diid.stayflow.finance.application.result.OpenCashShiftResult
import com.diid.stayflow.finance.domain.port.outbound.CashShiftRepository

class ReadOpenCashShiftService(
    private val work: FinanceUnitOfWork,
    private val access: FinanceAccess,
    private val shifts: CashShiftRepository,
) : ReadOpenCashShiftUseCase {
    override fun execute(accommodationId: String) =
        financeOperation {
            work.execute {
                val scope = access.system(accommodationId, null, write = false)
                shifts.findOpen(scope.id)?.let { OpenCashShiftResult(it.id, it.businessDate, it.sequence, it.openedAt) }
            }
        }
}
