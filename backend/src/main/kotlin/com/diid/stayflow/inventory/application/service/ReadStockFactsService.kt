package com.diid.stayflow.inventory.application.service

import com.diid.stayflow.inventory.application.port.inbound.ReadStockFactsUseCase
import com.diid.stayflow.inventory.application.port.outbound.InventoryUnitOfWork
import com.diid.stayflow.inventory.application.query.InventoryFactsQuery
import com.diid.stayflow.inventory.application.result.StockFactsResult
import com.diid.stayflow.inventory.domain.port.outbound.InventoryFactsReader

class ReadStockFactsService(
    private val work: InventoryUnitOfWork,
    private val access: InventoryAccess,
    private val facts: InventoryFactsReader,
) : ReadStockFactsUseCase {
    override fun execute(query: InventoryFactsQuery) =
        inventoryOperation {
            work.execute {
                val scope = access.system(query.accommodationId)
                val (from, until) = factsWindow(scope, query)
                StockFactsResult(scope.id, query.from, query.to, facts.stock(scope.id, from, until).map { it.result() })
            }
        }
}
