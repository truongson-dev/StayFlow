package com.diid.stayflow.inventory.adapter.inbound.web.response

import java.time.Instant

data class OrderStockAdjustmentResponse(
    val version: Long,
    val itemId: String,
    val itemName: String,
    val returnedQty: Int,
    val consumedQty: Int,
    val wastedQty: Int,
    val reason: String,
    val actor: InventoryActorResponse,
    val occurredAt: Instant,
)
