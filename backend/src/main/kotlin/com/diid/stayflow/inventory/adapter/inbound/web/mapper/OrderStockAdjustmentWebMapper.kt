package com.diid.stayflow.inventory.adapter.inbound.web.mapper

import com.diid.stayflow.inventory.adapter.inbound.web.response.InventoryActorResponse
import com.diid.stayflow.inventory.adapter.inbound.web.response.OrderStockAdjustmentResponse
import com.diid.stayflow.inventory.application.result.OrderStockAdjustmentResult

fun OrderStockAdjustmentResult.response() =
    OrderStockAdjustmentResponse(
        version,
        itemId,
        itemName,
        returnedQty,
        consumedQty,
        wastedQty,
        reason,
        InventoryActorResponse(actor.type, actor.id),
        occurredAt,
    )
