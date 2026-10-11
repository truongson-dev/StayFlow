package com.diid.stayflow.inventory.domain.model

import com.diid.stayflow.inventory.domain.exception.invalidField

/** Physical outcome of goods removed from a served order; financial credits do not imply a return. */
data class OrderStockDispositionLine(
    val itemId: String,
    val returnedQty: Int,
    val consumedQty: Int,
    val wastedQty: Int,
) {
    init {
        if (itemId.isBlank() || returnedQty < 0 || consumedQty < 0 || wastedQty < 0) {
            invalidField("stockDisposition.items", "Item and nonnegative physical quantities are required")
        }
        if (total !in 1..Int.MAX_VALUE.toLong()) {
            invalidField("stockDisposition.items", "A physical disposition needs a positive quantity within stock limits")
        }
    }

    val total: Long get() = returnedQty.toLong() + consumedQty + wastedQty
}

data class OrderStockDisposition(
    val reason: String,
    val items: List<OrderStockDispositionLine>,
) {
    init {
        if (reason.isBlank() || reason.length > InventoryTextLimits.REASON) {
            invalidField("stockDisposition.reason", "A physical adjustment needs a reason of 1 to 500 characters")
        }
        if (items.isEmpty() || items.size > InventoryLimits.ORDER_ITEMS || items.distinctBy { it.itemId }.size != items.size) {
            invalidField("stockDisposition.items", "Physical dispositions must name each affected item once")
        }
    }
}

/** Audit independently from stock movements: consumed/wasted goods have already left stock when served. */
data class OrderStockAdjustment(
    val accommodationId: String,
    val orderId: String,
    val orderVersion: Long,
    val disposition: OrderStockDisposition,
    val actor: InventoryActorRef,
    val occurredAt: java.time.Instant,
)
