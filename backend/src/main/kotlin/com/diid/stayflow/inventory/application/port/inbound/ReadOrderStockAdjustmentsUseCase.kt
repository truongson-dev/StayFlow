package com.diid.stayflow.inventory.application.port.inbound

import com.diid.stayflow.inventory.application.query.InventoryRecordQuery
import com.diid.stayflow.inventory.application.result.OrderStockAdjustmentResult

fun interface ReadOrderStockAdjustmentsUseCase {
    fun execute(query: InventoryRecordQuery): List<OrderStockAdjustmentResult>
}
