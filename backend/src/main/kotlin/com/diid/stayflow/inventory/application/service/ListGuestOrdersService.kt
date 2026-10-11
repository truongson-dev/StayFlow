package com.diid.stayflow.inventory.application.service

import com.diid.stayflow.inventory.application.port.inbound.ListGuestOrdersUseCase
import com.diid.stayflow.inventory.application.port.outbound.InventoryUnitOfWork
import com.diid.stayflow.inventory.application.query.GuestOrdersQuery
import com.diid.stayflow.inventory.domain.model.InventoryPage
import com.diid.stayflow.inventory.domain.model.OrderFilter
import com.diid.stayflow.inventory.domain.port.outbound.ServiceOrderRepository

class ListGuestOrdersService(
    private val work: InventoryUnitOfWork,
    private val access: InventoryAccess,
    private val orders: ServiceOrderRepository,
) : ListGuestOrdersUseCase {
    override fun execute(query: GuestOrdersQuery) =
        inventoryOperation {
            work.execute {
                val guest = access.guest(query.accommodationId)
                orders
                    .list(guest.scope.id, OrderFilter(null, null, guest.reservationId), InventoryPage(query.page, query.size))
                    .result { it.guestResult() }
            }
        }
}
