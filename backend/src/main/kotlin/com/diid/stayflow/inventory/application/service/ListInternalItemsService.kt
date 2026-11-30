package com.diid.stayflow.inventory.application.service

import com.diid.stayflow.inventory.application.port.inbound.ListInternalItemsUseCase
import com.diid.stayflow.inventory.application.port.outbound.InventoryUnitOfWork
import com.diid.stayflow.inventory.application.query.ListInternalItemsQuery
import com.diid.stayflow.inventory.domain.model.InternalItemFilter
import com.diid.stayflow.inventory.domain.model.InternalItemGroup
import com.diid.stayflow.inventory.domain.model.InventoryPage
import com.diid.stayflow.inventory.domain.model.parseEnum
import com.diid.stayflow.inventory.domain.port.outbound.InternalItemRepository

class ListInternalItemsService(
    private val work: InventoryUnitOfWork,
    private val access: InventoryAccess,
    private val items: InternalItemRepository,
) : ListInternalItemsUseCase {
    override fun execute(query: ListInternalItemsQuery) =
        inventoryOperation {
            work.execute {
                val scope = access.require(query.accommodationId, InventoryPermission.ITEM_READ)
                val filter =
                    InternalItemFilter(
                        searchText(query.q),
                        query.group?.let { parseEnum(InternalItemGroup.entries, it, "group") },
                        query.low,
                    )
                items.list(scope.id, filter, InventoryPage(query.page, query.size)).result { it.result() }
            }
        }
}
