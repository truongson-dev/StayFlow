package com.diid.stayflow.inventory.application.service

import com.diid.stayflow.inventory.application.port.inbound.ListMovementsUseCase
import com.diid.stayflow.inventory.application.port.outbound.InventoryUnitOfWork
import com.diid.stayflow.inventory.application.query.ListMovementsQuery
import com.diid.stayflow.inventory.domain.model.InventoryPage
import com.diid.stayflow.inventory.domain.model.InventoryStore
import com.diid.stayflow.inventory.domain.model.MovementFilter
import com.diid.stayflow.inventory.domain.model.parseEnum
import com.diid.stayflow.inventory.domain.port.outbound.StockMovementRepository

class ListMovementsService(
    private val work: InventoryUnitOfWork,
    private val access: InventoryAccess,
    private val movements: StockMovementRepository,
) : ListMovementsUseCase {
    override fun execute(query: ListMovementsQuery) =
        inventoryOperation {
            work.execute {
                val scope = access.require(query.accommodationId, InventoryPermission.DOCUMENT_READ)
                val filter =
                    MovementFilter(
                        query.store?.let { parseEnum(InventoryStore.entries, it, "store") },
                        query.itemId?.takeIf { it.isNotBlank() },
                        query.documentId?.takeIf { it.isNotBlank() },
                    )
                movements.list(scope.id, filter, InventoryPage(query.page, query.size)).result { it.result() }
            }
        }
}
