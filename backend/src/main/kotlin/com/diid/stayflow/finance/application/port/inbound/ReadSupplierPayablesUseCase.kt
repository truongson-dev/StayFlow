package com.diid.stayflow.finance.application.port.inbound

import com.diid.stayflow.finance.application.query.SupplierPayablesQuery
import com.diid.stayflow.finance.application.result.SupplierPayableResult

/** System read for inventory: Σ remaining AP per supplier, computed at read time; every requested id is answered. */
fun interface ReadSupplierPayablesUseCase {
    fun execute(query: SupplierPayablesQuery): List<SupplierPayableResult>
}
