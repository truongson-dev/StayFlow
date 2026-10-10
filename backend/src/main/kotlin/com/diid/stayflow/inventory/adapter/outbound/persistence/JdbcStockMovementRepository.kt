package com.diid.stayflow.inventory.adapter.outbound.persistence

import com.diid.stayflow.inventory.domain.model.InventoryPage
import com.diid.stayflow.inventory.domain.model.InventorySlice
import com.diid.stayflow.inventory.domain.model.InventoryStore
import com.diid.stayflow.inventory.domain.model.MovementFilter
import com.diid.stayflow.inventory.domain.model.MovementSource
import com.diid.stayflow.inventory.domain.model.StockMovement
import com.diid.stayflow.inventory.domain.port.outbound.StockMovementRepository
import org.springframework.jdbc.core.JdbcTemplate
import org.springframework.jdbc.core.RowMapper

/**
 * Insert and read only: the ledger is never updated or deleted. A FRONT row references `item_id`, an INTERNAL row
 * `internal_item_id`; reads fold both into one item id.
 */
class JdbcStockMovementRepository(
    private val jdbc: JdbcTemplate,
) : StockMovementRepository {
    override fun counts(
        accommodationId: String,
        store: InventoryStore,
        itemIds: Set<String>,
    ): Map<String, Long> {
        if (itemIds.isEmpty()) return emptyMap()
        val column = storeColumn(store)
        val found =
            jdbc
                .query(
                    "SELECT $column AS item_id, count(*) AS movement_count FROM inventory_movements " +
                        "WHERE accommodation_id = ? AND $column = ANY (?) GROUP BY $column",
                    RowMapper { r, _ -> r.getString("item_id") to r.getLong("movement_count") },
                    accommodationId,
                    itemIds.toTypedArray(),
                ).toMap()
        return itemIds.associateWith { found[it] ?: 0L }
    }

    override fun insertAll(movements: List<StockMovement>) {
        if (movements.isEmpty()) return
        jdbc.batchUpdate(
            "INSERT INTO inventory_movements (id, accommodation_id, item_id, internal_item_id, source, source_id, qty_delta, " +
                "stock_before, stock_after, unit_cost, note, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)",
            movements.map {
                arrayOf<Any?>(
                    it.id,
                    it.accommodationId,
                    it.itemId.takeIf { _ -> it.store == InventoryStore.FRONT },
                    it.itemId.takeIf { _ -> it.store == InventoryStore.INTERNAL },
                    it.source.name,
                    it.sourceId,
                    it.qtyDelta,
                    it.stockBefore,
                    it.stockAfter,
                    it.unitCost,
                    it.note,
                    it.createdAt.sql(),
                )
            },
        )
    }

    override fun bySource(
        accommodationId: String,
        source: MovementSource,
        sourceId: String,
    ): List<StockMovement> =
        jdbc.query(
            "$SELECT WHERE accommodation_id = ? AND source = ? AND source_id = ? ORDER BY created_at, id",
            ROW,
            accommodationId,
            source.name,
            sourceId,
        )

    override fun list(
        accommodationId: String,
        filter: MovementFilter,
        page: InventoryPage,
    ): InventorySlice<StockMovement> {
        val where = InventoryWhere(accommodationId)
        filter.store?.let { where.and(storeColumn(it) + " IS NOT NULL") }
        filter.itemId?.let { where.and("(item_id = ? OR internal_item_id = ?)", it, it) }
        filter.documentId?.let { where.and("source IN ('DOCUMENT', 'DOCUMENT_VOID') AND source_id = ?", it) }
        val (sql, args) = where.page("created_at DESC, id DESC", page)
        return InventorySlice.of(jdbc.query(SELECT + sql, ROW, *args), page)
    }

    private companion object {
        const val SELECT =
            "SELECT id, accommodation_id, coalesce(item_id, internal_item_id) AS item_id, " +
                "CASE WHEN item_id IS NULL THEN 'INTERNAL' ELSE 'FRONT' END AS store, source, source_id, qty_delta, stock_before, " +
                "stock_after, unit_cost, note, created_at FROM inventory_movements"

        val ROW =
            RowMapper { r, _ ->
                StockMovement(
                    r.getString("id"),
                    r.getString("accommodation_id"),
                    InventoryStore.valueOf(r.getString("store")),
                    r.getString("item_id"),
                    MovementSource.valueOf(r.getString("source")),
                    r.getString("source_id"),
                    r.getInt("qty_delta"),
                    r.getInt("stock_before"),
                    r.getInt("stock_after"),
                    r.getLong("unit_cost"),
                    r.getString("note"),
                    r.instant("created_at"),
                )
            }
    }
}
