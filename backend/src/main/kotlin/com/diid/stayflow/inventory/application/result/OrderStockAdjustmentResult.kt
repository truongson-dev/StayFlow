package com.diid.stayflow.inventory.application.result

import java.time.Instant

data class OrderStockAdjustmentResult(
    val version: Long,
    val itemId: String,
    val itemName: String,
    val returnedQty: Int,
    val consumedQty: Int,
    val wastedQty: Int,
    val reason: String,
    val actor: InventoryActorResult,
    val occurredAt: Instant,
)
