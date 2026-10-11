package com.diid.stayflow.inventory.application.service

import com.diid.stayflow.inventory.application.port.inbound.ReadServiceOrderUseCase
import com.diid.stayflow.inventory.application.port.outbound.InventoryUnitOfWork
import com.diid.stayflow.inventory.application.query.InventoryRecordQuery
import com.diid.stayflow.inventory.domain.exception.missing
import com.diid.stayflow.inventory.domain.port.outbound.ServiceOrderRepository

class ReadServiceOrderService(
    private val work: InventoryUnitOfWork,
    private val access: InventoryAccess,
    private val orders: ServiceOrderRepository,
    private val views: ServiceOrderViews,
) : ReadServiceOrderUseCase {
    override fun execute(query: InventoryRecordQuery) =
        inventoryOperation {
            work.execute {
                val scope = access.require(query.accommodationId, InventoryPermission.ORDER_READ)
                views.result(scope, orders.find(scope.id, query.id) ?: missing("Service order not found"))
            }
        }
}
