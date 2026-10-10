package com.diid.stayflow.inventory.adapter.outbound.persistence

import com.diid.stayflow.inventory.domain.model.CatalogItem
import com.diid.stayflow.inventory.domain.model.InventoryPage
import com.diid.stayflow.inventory.domain.model.InventorySlice
import com.diid.stayflow.inventory.domain.model.ItemDetails
import com.diid.stayflow.inventory.domain.model.ItemFilter
import com.diid.stayflow.inventory.domain.model.ItemGroup
import com.diid.stayflow.inventory.domain.model.ItemType
import com.diid.stayflow.inventory.domain.port.outbound.CatalogItemRepository
import org.springframework.jdbc.core.JdbcTemplate
import org.springframework.jdbc.core.RowMapper

class JdbcCatalogItemRepository(
    private val jdbc: JdbcTemplate,
) : CatalogItemRepository {
    override fun find(
        accommodationId: String,
        id: String,
    ): CatalogItem? = jdbc.query("$SELECT WHERE accommodation_id = ? AND id = ?", ROW, accommodationId, id).singleOrNull()

    override fun findAll(
        accommodationId: String,
        ids: Collection<String>,
        lock: Boolean,
    ): List<CatalogItem> {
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
        filter: ItemFilter,
        page: InventoryPage,
    ): InventorySlice<CatalogItem> {
        val where = InventoryWhere(accommodationId)
        filter.q?.let { where.search(it, "code", "name") }
        filter.type?.let { where.and("type = ?", it.name) }
        filter.group?.let { where.and("item_group = ?", it.name) }
        filter.active?.let { where.and("is_active = ?", it) }
        when (filter.low) {
            true -> where.and("type = 'GOODS' AND stock <= low_threshold")
            false -> where.and("NOT (type = 'GOODS' AND stock <= low_threshold)")
            null -> Unit
        }
        val (sql, args) = where.page("code, id", page)
        return InventorySlice.of(jdbc.query(SELECT + sql, ROW, *args), page)
    }

    override fun insert(item: CatalogItem) {
        val details = item.details
        jdbc.update(
            "INSERT INTO catalog_items (id, accommodation_id, code, name, type, item_group, unit, price, has_vat, stock, low_threshold, " +
                "is_active, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)",
            item.id,
            item.accommodationId,
            item.code,
            details.name,
            item.type.name,
            details.group.name,
            details.unit,
            details.price,
            details.hasVat,
            item.stock,
            details.lowThreshold,
            item.active,
            item.createdAt.sql(),
            item.updatedAt.sql(),
        )
    }

    override fun update(item: CatalogItem) {
        val details = item.details
        jdbc.update(
            "UPDATE catalog_items SET name = ?, item_group = ?, unit = ?, price = ?, has_vat = ?, low_threshold = ?, is_active = ?, " +
                "updated_at = ? WHERE accommodation_id = ? AND id = ?",
            details.name,
            details.group.name,
            details.unit,
            details.price,
            details.hasVat,
            details.lowThreshold,
            item.active,
            item.updatedAt.sql(),
            item.accommodationId,
            item.id,
        )
    }

    override fun updateStock(item: CatalogItem) {
        jdbc.update(
            "UPDATE catalog_items SET stock = ?, updated_at = ? WHERE accommodation_id = ? AND id = ?",
            item.stock,
            item.updatedAt.sql(),
            item.accommodationId,
            item.id,
        )
    }

    private companion object {
        const val SELECT =
            "SELECT id, accommodation_id, code, name, type, item_group, unit, price, has_vat, stock, low_threshold, is_active, " +
                "created_at, updated_at FROM catalog_items"

        val ROW =
            RowMapper { r, _ ->
                CatalogItem(
                    r.getString("id"),
                    r.getString("accommodation_id"),
                    r.getString("code"),
                    ItemType.valueOf(r.getString("type")),
                    ItemDetails(
                        r.getString("name"),
                        ItemGroup.valueOf(r.getString("item_group")),
                        r.getString("unit"),
                        r.getLong("price"),
                        r.getBoolean("has_vat"),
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
