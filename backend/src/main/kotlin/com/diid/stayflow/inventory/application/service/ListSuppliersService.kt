package com.diid.stayflow.inventory.application.service

import com.diid.stayflow.inventory.application.port.inbound.ListSuppliersUseCase
import com.diid.stayflow.inventory.application.port.outbound.InventoryUnitOfWork
import com.diid.stayflow.inventory.application.query.ListSuppliersQuery
import com.diid.stayflow.inventory.application.result.InventoryPageResult
import com.diid.stayflow.inventory.domain.model.InventoryPage
import com.diid.stayflow.inventory.domain.model.InventoryTextLimits
import com.diid.stayflow.inventory.domain.model.SupplierFilter
import com.diid.stayflow.inventory.domain.port.outbound.SupplierRepository

class ListSuppliersService(
    private val work: InventoryUnitOfWork,
    private val access: InventoryAccess,
    private val suppliers: SupplierRepository,
    private val directory: SupplierDirectory,
) : ListSuppliersUseCase {
    override fun execute(query: ListSuppliersQuery) =
        inventoryOperation {
            work.execute {
                val scope = access.require(query.accommodationId, InventoryPermission.SUPPLIER_READ)
                val slice =
                    suppliers.list(scope.id, SupplierFilter(searchText(query.q), query.active), InventoryPage(query.page, query.size))
                InventoryPageResult(directory.results(scope.id, slice.items), slice.page, slice.size, slice.hasNext)
            }
        }
}

/** A trimmed search text, blank = no filter. */
internal fun searchText(q: String?): String? = q?.trim()?.takeIf { it.isNotEmpty() }?.take(InventoryTextLimits.QUERY)
