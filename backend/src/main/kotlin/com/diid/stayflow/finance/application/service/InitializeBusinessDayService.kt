package com.diid.stayflow.finance.application.service

import com.diid.stayflow.finance.application.port.inbound.InitializeBusinessDayUseCase
import com.diid.stayflow.finance.application.port.outbound.FinanceUnitOfWork

class InitializeBusinessDayService(
    private val work: FinanceUnitOfWork,
    private val access: FinanceAccess,
    private val days: BusinessDays,
) : InitializeBusinessDayUseCase {
    override fun execute(accommodationId: String) {
        financeOperation {
            work.execute {
                days.current(access.system(accommodationId, null, write = true))
            }
        }
    }
}
