package com.diid.stayflow.finance.application.service

import com.diid.stayflow.finance.application.port.inbound.ListCashEntriesUseCase
import com.diid.stayflow.finance.application.port.outbound.FinanceUnitOfWork
import com.diid.stayflow.finance.application.query.ListCashEntriesQuery
import com.diid.stayflow.finance.domain.model.FinancePage
import com.diid.stayflow.finance.domain.model.FinancePermission
import com.diid.stayflow.finance.domain.port.outbound.CashEntryRepository

class ListCashEntriesService(
    private val work: FinanceUnitOfWork,
    private val access: FinanceAccess,
    private val entries: CashEntryRepository,
) : ListCashEntriesUseCase {
    override fun execute(query: ListCashEntriesQuery) =
        financeOperation {
            work.execute {
                val scope = access.require(query.accommodationId, FinancePermission.ENTRY_READ)
                val filter = cashEntryFilter(query.direction, query.group, query.method, query.shiftId, query.from, query.to)
                entries.list(scope.id, filter, FinancePage(query.page, query.size)).result { it.result() }
            }
        }
}
