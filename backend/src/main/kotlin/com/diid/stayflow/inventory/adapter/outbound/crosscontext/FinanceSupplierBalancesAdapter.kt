package com.diid.stayflow.inventory.adapter.outbound.crosscontext

import com.diid.stayflow.finance.application.port.inbound.ReadSupplierPayablesUseCase
import com.diid.stayflow.finance.application.query.SupplierPayablesQuery
import com.diid.stayflow.inventory.application.port.outbound.SupplierBalances

class FinanceSupplierBalancesAdapter(
    private val payables: ReadSupplierPayablesUseCase,
) : SupplierBalances {
    override fun payable(
        accommodationId: String,
        supplierIds: Set<String>,
    ): Map<String, Long> {
        if (supplierIds.isEmpty()) return emptyMap()
        return inventoryContext {
            payables.execute(SupplierPayablesQuery(accommodationId, supplierIds)).associate { it.supplierId to it.payable }
        }
    }
}
