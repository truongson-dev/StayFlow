package com.diid.stayflow.inventory.application.service

import com.diid.stayflow.inventory.application.port.inbound.ListServiceOrdersUseCase
import com.diid.stayflow.inventory.application.port.outbound.InventoryUnitOfWork
import com.diid.stayflow.inventory.application.query.ListServiceOrdersQuery
import com.diid.stayflow.inventory.application.result.InventoryPageResult
import com.diid.stayflow.inventory.domain.model.InventoryPage
import com.diid.stayflow.inventory.domain.model.OrderFilter
import com.diid.stayflow.inventory.domain.model.OrderStatus
import com.diid.stayflow.inventory.domain.model.parseEnum
import com.diid.stayflow.inventory.domain.port.outbound.ServiceOrderRepository

class ListServiceOrdersService(
    private val work: InventoryUnitOfWork,
    private val access: InventoryAccess,
    private val orders: ServiceOrderRepository,
    private val views: ServiceOrderViews,
) : ListServiceOrdersUseCase {
    override fun execute(query: ListServiceOrdersQuery) =
        inventoryOperation {
            work.execute {
                val scope = access.require(query.accommodationId, InventoryPermission.ORDER_READ)
                val filter =
                    OrderFilter(
                        query.status?.let { parseEnum(OrderStatus.entries, it, "status") },
                        query.bookingId?.takeIf { it.isNotBlank() },
                        query.reservationId?.takeIf { it.isNotBlank() },
                    )
                val page = orders.list(scope.id, filter, InventoryPage(query.page, query.size))
                InventoryPageResult(views.results(scope, page.items), page.page, page.size, page.hasNext)
            }
        }
}
