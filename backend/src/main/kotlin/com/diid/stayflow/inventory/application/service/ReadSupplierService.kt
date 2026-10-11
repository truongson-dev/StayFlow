package com.diid.stayflow.inventory.application.service

import com.diid.stayflow.inventory.application.port.inbound.ReadSupplierUseCase
import com.diid.stayflow.inventory.application.port.outbound.InventoryUnitOfWork
import com.diid.stayflow.inventory.application.query.InventoryRecordQuery

class ReadSupplierService(
    private val work: InventoryUnitOfWork,
    private val access: InventoryAccess,
    private val directory: SupplierDirectory,
) : ReadSupplierUseCase {
    override fun execute(query: InventoryRecordQuery) =
        inventoryOperation {
            work.execute {
                val scope = access.require(query.accommodationId, InventoryPermission.SUPPLIER_READ)
                directory.result(directory.require(scope.id, query.id))
            }
        }
}
