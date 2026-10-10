package com.diid.stayflow.inventory.domain.port.outbound

import com.diid.stayflow.inventory.domain.model.OrderStockAdjustment

interface OrderStockAdjustmentRepository {
    fun append(adjustment: OrderStockAdjustment)

    fun list(
        accommodationId: String,
        orderId: String,
    ): List<OrderStockAdjustment>
}
