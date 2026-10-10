package com.diid.stayflow.inventory.domain.service

import com.diid.stayflow.inventory.domain.exception.invalid
import com.diid.stayflow.inventory.domain.model.MovementSource
import com.diid.stayflow.inventory.domain.model.StockMovement
import com.diid.stayflow.inventory.domain.model.StockedItem
import java.time.Instant

/**
 * The items of one store that one transaction locked, with the movements it applied in order. Each change sees the stock the
 * previous one left, so two lines of the same item are checked against the running balance.
 */
class StockBook(
    items: Collection<StockedItem>,
    private val ids: () -> String,
    private val now: Instant,
) {
    private val current = items.associateBy { it.id }.toMutableMap()
    private val changed = linkedSetOf<String>()
    private val applied = mutableListOf<StockMovement>()

    val movements: List<StockMovement> get() = applied.toList()

    /** Items whose stock changed, in the order they were first touched. */
    val changedItems: List<StockedItem> get() = changed.map { item(it) }

    fun item(itemId: String): StockedItem = current[itemId] ?: invalid("Item $itemId is not held by this stock book")

    fun stock(itemId: String): Int = item(itemId).stock

    fun apply(
        itemId: String,
        delta: Int,
        source: MovementSource,
        sourceId: String,
        negativeCode: String,
        unitCost: Long = 0,
        note: String? = null,
    ): StockMovement {
        val (moved, movement) = item(itemId).move(ids(), delta, source, sourceId, unitCost, note, negativeCode, now)
        current[itemId] = moved
        changed += itemId
        applied += movement
        return movement
    }

    companion object {
        const val NEGATIVE = "INVENTORY_STOCK_NEGATIVE"
        const val NEGATIVE_ON_VOID = "INVENTORY_STOCK_NEGATIVE_ON_VOID"
    }
}
