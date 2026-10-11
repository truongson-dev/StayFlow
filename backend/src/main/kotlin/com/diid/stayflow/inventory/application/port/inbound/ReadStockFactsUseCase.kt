package com.diid.stayflow.inventory.application.port.inbound

import com.diid.stayflow.inventory.application.query.InventoryFactsQuery
import com.diid.stayflow.inventory.application.result.StockFactsResult

/**
 * System read for reporting (inventory report, low-stock exception): every GOODS item with its current stock and
 * the ledger of business dates `[from, to]`, counting only documents that are still POSTED. No actor.
 */
fun interface ReadStockFactsUseCase {
    fun execute(query: InventoryFactsQuery): StockFactsResult
}
