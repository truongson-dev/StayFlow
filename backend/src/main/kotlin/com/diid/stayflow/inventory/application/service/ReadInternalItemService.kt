package com.diid.stayflow.inventory.application.service

import com.diid.stayflow.inventory.application.port.inbound.ReadInternalItemUseCase
import com.diid.stayflow.inventory.application.port.outbound.InventoryUnitOfWork
import com.diid.stayflow.inventory.application.query.InventoryRecordQuery
import com.diid.stayflow.inventory.domain.exception.missing
import com.diid.stayflow.inventory.domain.port.outbound.InternalItemRepository

class ReadInternalItemService(
    private val work: InventoryUnitOfWork,
    private val access: InventoryAccess,
    private val items: InternalItemRepository,
) : ReadInternalItemUseCase {
    override fun execute(query: InventoryRecordQuery) =
        inventoryOperation {
            work.execute {
                val scope = access.require(query.accommodationId, InventoryPermission.ITEM_READ)
                (items.find(scope.id, query.id) ?: missing("Internal item not found")).result()
            }
        }
}
