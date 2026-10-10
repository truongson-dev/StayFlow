package com.diid.stayflow.inventory.application.service

import com.diid.stayflow.inventory.application.port.inbound.ListItemsUseCase
import com.diid.stayflow.inventory.application.port.outbound.InventoryUnitOfWork
import com.diid.stayflow.inventory.application.query.ListItemsQuery
import com.diid.stayflow.inventory.domain.model.InventoryPage
import com.diid.stayflow.inventory.domain.model.ItemFilter
import com.diid.stayflow.inventory.domain.model.ItemGroup
import com.diid.stayflow.inventory.domain.model.ItemType
import com.diid.stayflow.inventory.domain.model.parseEnum
import com.diid.stayflow.inventory.domain.port.outbound.CatalogItemRepository

class ListItemsService(
    private val work: InventoryUnitOfWork,
    private val access: InventoryAccess,
    private val items: CatalogItemRepository,
) : ListItemsUseCase {
    override fun execute(query: ListItemsQuery) =
        inventoryOperation {
            work.execute {
                val scope = access.require(query.accommodationId, InventoryPermission.ITEM_READ)
                val filter =
                    ItemFilter(
                        searchText(query.q),
                        query.type?.let { parseEnum(ItemType.entries, it, "type") },
                        query.group?.let { parseEnum(ItemGroup.entries, it, "group") },
                        query.low,
                    )
                items.list(scope.id, filter, InventoryPage(query.page, query.size)).result { it.result() }
            }
        }
}
