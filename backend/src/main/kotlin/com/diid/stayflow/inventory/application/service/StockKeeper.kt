package com.diid.stayflow.inventory.application.service

import com.diid.stayflow.inventory.domain.exception.missing
import com.diid.stayflow.inventory.domain.model.CatalogItem
import com.diid.stayflow.inventory.domain.model.InternalItem
import com.diid.stayflow.inventory.domain.model.InventoryStore
import com.diid.stayflow.inventory.domain.port.outbound.CatalogItemRepository
import com.diid.stayflow.inventory.domain.port.outbound.InternalItemRepository
import com.diid.stayflow.inventory.domain.port.outbound.StockMovementRepository
import com.diid.stayflow.inventory.domain.service.StockBook
import java.util.UUID

/**
 * Every stock change runs here, within one store: the touched items are locked `FOR UPDATE` in id order, the domain
 * applies the deltas against the locked stock, then the new stock and the ledger rows are written in the same
 * transaction.
 */
class StockKeeper(
    private val items: CatalogItemRepository,
    private val internalItems: InternalItemRepository,
    private val movements: StockMovementRepository,
) {
    fun <T> change(
        scope: InventoryScope,
        store: InventoryStore,
        itemIds: Collection<String>,
        block: (StockBook) -> T,
    ): T {
        val ids = itemIds.toSortedSet()
        val locked =
            when (store) {
                InventoryStore.FRONT -> items.findAll(scope.id, ids, lock = true)
                InventoryStore.INTERNAL -> internalItems.findAll(scope.id, ids, lock = true)
            }
        if (locked.size != ids.size) missing(notFound(store))
        val book = StockBook(locked, { UUID.randomUUID().toString() }, scope.now)
        val result = block(book)
        book.changedItems.forEach {
            when (it) {
                is CatalogItem -> items.updateStock(it)
                is InternalItem -> internalItems.updateStock(it)
            }
        }
        movements.insertAll(book.movements)
        return result
    }

    /** Caller holds the item locks through [change]; no clock-dependent ordering is used. */
    fun movementCounts(
        scope: InventoryScope,
        store: InventoryStore,
        itemIds: Set<String>,
    ): Map<String, Long> = movements.counts(scope.id, store, itemIds)

    companion object {
        fun notFound(store: InventoryStore) =
            when (store) {
                InventoryStore.FRONT -> "Catalog item not found"
                InventoryStore.INTERNAL -> "Internal item not found"
            }
    }
}
