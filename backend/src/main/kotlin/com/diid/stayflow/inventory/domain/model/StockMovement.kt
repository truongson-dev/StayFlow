package com.diid.stayflow.inventory.domain.model

import com.diid.stayflow.inventory.domain.exception.conflict
import com.diid.stayflow.inventory.domain.exception.invalid
import com.diid.stayflow.inventory.domain.exception.invalidField
import java.time.Instant

enum class MovementSource {
    DOCUMENT,
    DOCUMENT_VOID,
    SERVICE_ORDER,
    SERVICE_ORDER_REVERSAL,
}

/** One append-only ledger row of an item of [store]: `stockAfter = stockBefore + qtyDelta ≥ 0`, `qtyDelta ≠ 0`. */
data class StockMovement(
    val id: String,
    val accommodationId: String,
    val store: InventoryStore,
    val itemId: String,
    val source: MovementSource,
    val sourceId: String,
    val qtyDelta: Int,
    val stockBefore: Int,
    val stockAfter: Int,
    val unitCost: Long,
    val note: String?,
    val createdAt: Instant,
) {
    init {
        if (id.isBlank() || accommodationId.isBlank() || itemId.isBlank() || sourceId.isBlank()) invalid("Invalid movement")
        if (qtyDelta == 0 || stockAfter < 0 || stockAfter.toLong() != stockBefore.toLong() + qtyDelta) invalid("Invalid movement delta")
        if (unitCost < 0) invalid("Invalid movement cost")
    }
}

/** An item whose stock the ledger moves, in whichever store holds it. */
sealed interface StockedItem {
    val id: String
    val accommodationId: String
    val code: String
    val stock: Int
    val store: InventoryStore

    /**
     * Applies one ledger delta. A result below 0 is refused with [negativeCode]
     * (`INVENTORY_STOCK_NEGATIVE`, or `INVENTORY_STOCK_NEGATIVE_ON_VOID` while reversing a document).
     */
    fun move(
        movementId: String,
        delta: Int,
        source: MovementSource,
        sourceId: String,
        unitCost: Long,
        note: String?,
        negativeCode: String,
        now: Instant,
    ): Pair<StockedItem, StockMovement>
}

/** The movement of [delta] from the item's current stock; the item applies `stockAfter` itself. */
internal fun StockedItem.movement(
    movementId: String,
    delta: Int,
    source: MovementSource,
    sourceId: String,
    unitCost: Long,
    note: String?,
    negativeCode: String,
    now: Instant,
): StockMovement {
    if (delta == 0) invalid("A movement needs a non-zero quantity")
    val after = stock.toLong() + delta
    if (after < 0) {
        // No item code in the message: a guest order short of stock receives this failure too.
        conflict("Stock would fall below 0", negativeCode, mapOf("itemId" to id, "stock" to stock, "qtyDelta" to delta))
    }
    if (after > Int.MAX_VALUE) invalidField("qty", "Stock is out of range")
    return StockMovement(movementId, accommodationId, store, id, source, sourceId, delta, stock, after.toInt(), unitCost, note, now)
}
