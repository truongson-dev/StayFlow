package com.diid.stayflow.inventory.adapter.outbound.persistence

import com.diid.stayflow.inventory.domain.model.InternalItem
import com.diid.stayflow.inventory.domain.model.InternalItemDetails
import com.diid.stayflow.inventory.domain.model.InternalItemFilter
import com.diid.stayflow.inventory.domain.model.InternalItemGroup
import com.diid.stayflow.inventory.domain.model.InventoryPage
import com.diid.stayflow.inventory.domain.model.InventorySlice
import com.diid.stayflow.inventory.domain.port.outbound.InternalItemRepository
import org.springframework.jdbc.core.JdbcTemplate
import org.springframework.jdbc.core.RowMapper

class JdbcInternalItemRepository(
    private val jdbc: JdbcTemplate,
) : InternalItemRepository {
    override fun find(
        accommodationId: String,
        id: String,
    ): InternalItem? = jdbc.query("$SELECT WHERE accommodation_id = ? AND id = ?", ROW, accommodationId, id).singleOrNull()

    override fun findAll(
        accommodationId: String,
        ids: Collection<String>,
        lock: Boolean,
    ): List<InternalItem> {
        if (ids.isEmpty()) return emptyList()
        return jdbc.query(
            "$SELECT WHERE accommodation_id = ? AND id = ANY (?) ORDER BY id${if (lock) " FOR UPDATE" else ""}",
            ROW,
            accommodationId,
            ids.toSortedSet().toTypedArray(),
        )
    }

    override fun list(
        accommodationId: String,
        filter: InternalItemFilter,
        page: InventoryPage,
    ): InventorySlice<InternalItem> {
        val where = InventoryWhere(accommodationId)
        filter.q?.let { where.search(it, "code", "name") }
        filter.group?.let { where.and("item_group = ?", it.name) }
        when (filter.low) {
            true -> where.and("stock <= low_threshold")
            false -> where.and("stock > low_threshold")
            null -> Unit
        }
        val (sql, args) = where.page("code, id", page)
        return InventorySlice.of(jdbc.query(SELECT + sql, ROW, *args), page)
    }

    override fun insert(item: InternalItem) {
        val details = item.details
        jdbc.update(
            "INSERT INTO internal_items (id, accommodation_id, code, name, item_group, unit, stock, low_threshold, is_active, " +
                "created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)",
            item.id,
            item.accommodationId,
            item.code,
            details.name,
            details.group.name,
            details.unit,
            item.stock,
            details.lowThreshold,
            item.active,
            item.createdAt.sql(),
            item.updatedAt.sql(),
        )
    }

    override fun update(item: InternalItem) {
        val details = item.details
        jdbc.update(
            "UPDATE internal_items SET name = ?, item_group = ?, unit = ?, low_threshold = ?, is_active = ?, updated_at = ? " +
                "WHERE accommodation_id = ? AND id = ?",
            details.name,
            details.group.name,
            details.unit,
            details.lowThreshold,
            item.active,
            item.updatedAt.sql(),
            item.accommodationId,
            item.id,
        )
    }

    override fun updateStock(item: InternalItem) {
        jdbc.update(
            "UPDATE internal_items SET stock = ?, updated_at = ? WHERE accommodation_id = ? AND id = ?",
            item.stock,
            item.updatedAt.sql(),
            item.accommodationId,
            item.id,
        )
    }

    private companion object {
        const val SELECT =
            "SELECT id, accommodation_id, code, name, item_group, unit, stock, low_threshold, is_active, created_at, updated_at " +
                "FROM internal_items"

        val ROW =
            RowMapper { r, _ ->
                InternalItem(
                    r.getString("id"),
                    r.getString("accommodation_id"),
                    r.getString("code"),
                    InternalItemDetails(
                        r.getString("name"),
                        InternalItemGroup.valueOf(r.getString("item_group")),
                        r.getString("unit"),
                        r.getInt("low_threshold"),
                    ),
                    r.getInt("stock"),
                    r.getBoolean("is_active"),
                    r.instant("created_at"),
                    r.instant("updated_at"),
                )
            }
    }
}
