package com.diid.stayflow.inventory.application.service

import com.diid.stayflow.inventory.application.port.inbound.ReadOpenBookingOrdersUseCase
import com.diid.stayflow.inventory.application.port.outbound.InventoryUnitOfWork
import com.diid.stayflow.inventory.application.query.OpenBookingOrdersQuery
import com.diid.stayflow.inventory.application.result.OpenBookingOrderResult
import com.diid.stayflow.inventory.domain.port.outbound.ServiceOrderRepository

class ReadOpenBookingOrdersService(
    private val work: InventoryUnitOfWork,
    private val access: InventoryAccess,
    private val orders: ServiceOrderRepository,
) : ReadOpenBookingOrdersUseCase {
    override fun execute(query: OpenBookingOrdersQuery) =
        inventoryOperation {
            work.execute {
                val scope = access.system(query.accommodationId)
                orders
                    .openForBooking(scope.id, query.bookingId)
                    .filter { query.reservationId == null || it.reservationId == query.reservationId }
                    .map { OpenBookingOrderResult(it.id, it.code, it.status.name, it.guest?.settlement?.name) }
            }
        }
}
