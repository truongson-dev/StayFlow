package com.diid.stayflow.booking.adapter.outbound.crosscontext

import com.diid.stayflow.booking.application.port.outbound.BookingOpenOrders
import com.diid.stayflow.inventory.application.port.inbound.ReadOpenBookingOrdersUseCase
import com.diid.stayflow.inventory.application.query.OpenBookingOrdersQuery

class InventoryBookingOpenOrdersAdapter(
    private val orders: ReadOpenBookingOrdersUseCase,
) : BookingOpenOrders {
    override fun codes(
        accommodationId: String,
        bookingId: String?,
        reservationId: String?,
    ) = bookingContext { orders.execute(OpenBookingOrdersQuery(accommodationId, bookingId, reservationId)).map { it.orderCode } }
}
