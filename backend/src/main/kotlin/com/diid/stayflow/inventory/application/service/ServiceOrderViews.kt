package com.diid.stayflow.inventory.application.service

import com.diid.stayflow.inventory.application.port.outbound.InventoryOrderCustomers
import com.diid.stayflow.inventory.application.result.ServiceOrderResult
import com.diid.stayflow.inventory.domain.model.ServiceOrder

/**
 * A service order as staff read it: an order charged to a booking names that booking and its booker, read once per
 * call for all the orders shown. Native stays are named by their stay code, room and primary guest; a POS order
 * keeps its own `customerName`.
 */
class ServiceOrderViews(
    private val customers: InventoryOrderCustomers,
) {
    fun result(
        scope: InventoryScope,
        order: ServiceOrder,
    ): ServiceOrderResult = results(scope, listOf(order)).single()

    fun results(
        scope: InventoryScope,
        orders: List<ServiceOrder>,
    ): List<ServiceOrderResult> {
        val named = customers.of(scope.id, orders.mapNotNull { it.bookingId }.toSet())
        val stays = customers.stays(scope.id, orders.mapNotNull { it.reservationId }.toSet())
        return orders.map { order ->
            val customer = order.bookingId?.let(named::get)
            val stay = order.reservationId?.let(stays::get)
            order.result().copy(
                bookingCode = customer?.bookingCode,
                guestName = customer?.guestName ?: stay?.guestName,
                reservationCode = stay?.code,
                roomCode = stay?.roomCode,
            )
        }
    }
}
