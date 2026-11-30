package com.diid.stayflow.inventory.application.service

import com.diid.stayflow.inventory.application.port.inbound.ReadItemUseCase
import com.diid.stayflow.inventory.application.port.outbound.InventoryUnitOfWork
import com.diid.stayflow.inventory.application.query.InventoryRecordQuery
import com.diid.stayflow.inventory.domain.exception.missing
import com.diid.stayflow.inventory.domain.port.outbound.CatalogItemRepository

class ReadItemService(
    private val work: InventoryUnitOfWork,
    private val access: InventoryAccess,
    private val items: CatalogItemRepository,
) : ReadItemUseCase {
    override fun execute(query: InventoryRecordQuery) =
        inventoryOperation {
            work.execute {
                val scope = access.require(query.accommodationId, InventoryPermission.ITEM_READ)
                (items.find(scope.id, query.id) ?: missing("Catalog item not found")).result()
            }
        }
}
