package com.diid.stayflow.finance.application.service

import com.diid.stayflow.finance.application.port.inbound.ReadSupplierPayablesUseCase
import com.diid.stayflow.finance.application.port.outbound.FinanceUnitOfWork
import com.diid.stayflow.finance.application.query.SupplierPayablesQuery
import com.diid.stayflow.finance.application.result.SupplierPayableResult
import com.diid.stayflow.finance.domain.port.outbound.DebtRepository

class ReadSupplierPayablesService(
    private val work: FinanceUnitOfWork,
    private val debts: DebtRepository,
) : ReadSupplierPayablesUseCase {
    override fun execute(query: SupplierPayablesQuery) =
        financeOperation {
            work.execute {
                val payables =
                    if (query.supplierIds.isEmpty()) {
                        emptyMap()
                    } else {
                        debts.supplierPayables(
                            query.accommodationId,
                            query.supplierIds,
                        )
                    }
                query.supplierIds.sorted().map { SupplierPayableResult(it, payables[it] ?: 0) }
            }
        }
}
