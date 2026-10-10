package com.diid.stayflow.finance.application.service

import com.diid.stayflow.finance.application.port.inbound.ListDebtsUseCase
import com.diid.stayflow.finance.application.port.outbound.FinanceUnitOfWork
import com.diid.stayflow.finance.application.query.ListDebtsQuery
import com.diid.stayflow.finance.domain.model.DebtFilter
import com.diid.stayflow.finance.domain.model.DebtKind
import com.diid.stayflow.finance.domain.model.DebtStatus
import com.diid.stayflow.finance.domain.model.FinancePage
import com.diid.stayflow.finance.domain.model.FinancePermission
import com.diid.stayflow.finance.domain.model.parseEnum
import com.diid.stayflow.finance.domain.port.outbound.DebtRepository

class ListDebtsService(
    private val work: FinanceUnitOfWork,
    private val access: FinanceAccess,
    private val debts: DebtRepository,
) : ListDebtsUseCase {
    override fun execute(query: ListDebtsQuery) =
        financeOperation {
            work.execute {
                val scope = access.require(query.accommodationId, FinancePermission.DEBT_READ)
                val filter =
                    DebtFilter(
                        query.kind?.let { parseEnum(DebtKind.entries, it, "kind") },
                        query.status?.let { parseEnum(DebtStatus.entries, it, "status") },
                    )
                debts.list(scope.id, filter, FinancePage(query.page, query.size)).result { it.result(scope.today) }
            }
        }
}
