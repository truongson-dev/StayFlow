package com.diid.stayflow.inventory.application.service

import com.diid.stayflow.inventory.application.port.inbound.ListGuestItemsUseCase
import com.diid.stayflow.inventory.application.port.outbound.InventoryUnitOfWork
import com.diid.stayflow.inventory.application.port.outbound.InventoryVatRates
import com.diid.stayflow.inventory.application.query.GuestItemsQuery
import com.diid.stayflow.inventory.domain.model.InventoryPage
import com.diid.stayflow.inventory.domain.model.ItemFilter
import com.diid.stayflow.inventory.domain.model.ItemGroup
import com.diid.stayflow.inventory.domain.model.parseEnum
import com.diid.stayflow.inventory.domain.port.outbound.CatalogItemRepository

class ListGuestItemsService(
    private val work: InventoryUnitOfWork,
    private val access: InventoryAccess,
    private val items: CatalogItemRepository,
    private val vat: InventoryVatRates,
) : ListGuestItemsUseCase {
    override fun execute(query: GuestItemsQuery) =
        inventoryOperation {
            work.execute {
                val scope = access.guest(query.accommodationId, ordering = true).scope
                val filter =
                    ItemFilter(
                        searchText(query.q),
                        null,
                        query.group?.let { parseEnum(ItemGroup.entries, it, "group") },
                        null,
                        active = true,
                    )
                val percent = vat.percent(scope.id)
                items.list(scope.id, filter, InventoryPage(query.page, query.size)).result { it.guestResult(percent) }
            }
        }
}
