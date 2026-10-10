package com.diid.stayflow.inventory.application.port.inbound

import com.diid.stayflow.inventory.application.query.InventoryFactsQuery
import com.diid.stayflow.inventory.application.result.ServiceSalesFactsResult

/** System read for the services report: SERVED orders by `served_at` on business dates `[from, to]`, per item. No actor. */
fun interface ReadServiceSalesFactsUseCase {
    fun execute(query: InventoryFactsQuery): ServiceSalesFactsResult
}
