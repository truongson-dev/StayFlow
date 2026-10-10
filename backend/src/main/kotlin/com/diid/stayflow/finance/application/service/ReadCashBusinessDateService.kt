package com.diid.stayflow.finance.application.service

import com.diid.stayflow.finance.application.port.inbound.ReadCashBusinessDateUseCase
import com.diid.stayflow.finance.application.port.outbound.FinanceUnitOfWork
import com.diid.stayflow.finance.application.query.FinanceScopeQuery
import com.diid.stayflow.finance.domain.model.FinancePermission
import java.time.LocalDate

class ReadCashBusinessDateService(
    private val work: FinanceUnitOfWork,
    private val access: FinanceAccess,
    private val days: BusinessDays,
) : ReadCashBusinessDateUseCase {
    override fun execute(query: FinanceScopeQuery): LocalDate =
        financeOperation {
            work.execute {
                days.date(access.require(query.accommodationId, FinancePermission.ENTRY_READ))
            }
        }
}
