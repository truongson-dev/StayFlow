package com.diid.stayflow.inventory.adapter.outbound.persistence

import com.diid.stayflow.inventory.domain.model.ItemGroup
import com.diid.stayflow.inventory.domain.model.ItemType
import com.diid.stayflow.inventory.domain.model.ServiceSaleFact
import com.diid.stayflow.inventory.domain.model.StockFact
import com.diid.stayflow.inventory.domain.port.outbound.InventoryFactsReader
import org.springframework.jdbc.core.JdbcTemplate
import org.springframework.jdbc.core.RowMapper
import java.time.Instant

class JdbcInventoryFactsReader(
    private val jdbc: JdbcTemplate,
) : InventoryFactsReader {
    override fun stock(
        accommodationId: String,
        from: Instant,
        until: Instant,
    ): List<StockFact> =
        jdbc.query(
            """
            SELECT i.id, i.code, i.name, i.unit, i.item_group, i.is_active, i.stock - coalesce(later.delta, 0) AS stock, i.low_threshold,
                   coalesce(d.received, 0) AS received, coalesce(d.issued, 0) AS issued, coalesce(s.consumed, 0) AS consumed,
                   c.unit_cost AS last_unit_cost
            FROM catalog_items i
            LEFT JOIN (
                SELECT m.item_id, sum(greatest(m.qty_delta, 0)) AS received, sum(greatest(-m.qty_delta, 0)) AS issued
                FROM inventory_movements m
                JOIN inventory_documents doc ON doc.id = m.source_id AND doc.accommodation_id = m.accommodation_id AND doc.posted_at IS NOT NULL AND (doc.voided_at IS NULL OR doc.voided_at >= ?)
                WHERE m.accommodation_id = ? AND m.source = 'DOCUMENT' AND m.created_at >= ? AND m.created_at < ?
                GROUP BY m.item_id
            ) d ON d.item_id = i.id
            LEFT JOIN (
                SELECT item_id, -sum(qty_delta) AS consumed
                FROM inventory_movements
                WHERE accommodation_id = ? AND source IN ('SERVICE_ORDER', 'SERVICE_ORDER_REVERSAL') AND created_at >= ? AND created_at < ?
                GROUP BY item_id
            ) s ON s.item_id = i.id
            LEFT JOIN LATERAL (
                SELECT m.unit_cost
                FROM inventory_movements m
                JOIN inventory_documents doc ON doc.id = m.source_id AND doc.accommodation_id = m.accommodation_id
                    AND doc.posted_at IS NOT NULL AND (doc.voided_at IS NULL OR doc.voided_at >= ?) AND doc.type = 'IN'
                WHERE m.accommodation_id = i.accommodation_id AND m.item_id = i.id AND m.source = 'DOCUMENT' AND m.created_at < ?
                ORDER BY m.created_at DESC, m.id DESC
                LIMIT 1
            ) c ON true
            LEFT JOIN LATERAL (
                SELECT sum(m.qty_delta) AS delta FROM inventory_movements m
                WHERE m.accommodation_id = i.accommodation_id AND m.item_id = i.id AND m.created_at >= ?
            ) later ON true
            WHERE i.accommodation_id = ? AND i.type = 'GOODS' AND i.created_at < ?
            ORDER BY i.code, i.id
            """.trimIndent(),
            STOCK,
            until.sql(),
            accommodationId,
            from.sql(),
            until.sql(),
            accommodationId,
            from.sql(),
            until.sql(),
            until.sql(),
            until.sql(),
            until.sql(),
            accommodationId,
            until.sql(),
        )

    override fun serviceSales(
        accommodationId: String,
        from: Instant,
        until: Instant,
    ): List<ServiceSaleFact> =
        jdbc.query(
            """
            SELECT i.id, i.code, i.name, i.type, i.item_group,
                   sum(e.qty_delta) AS qty, sum(e.revenue_delta) AS revenue, sum(e.vat_delta) AS vat,
                   count(DISTINCT e.order_id) AS orders
            FROM inventory_service_sale_entries e
            JOIN catalog_items i ON i.id = e.item_id AND i.accommodation_id = e.accommodation_id
            WHERE e.accommodation_id = ? AND e.occurred_at >= ? AND e.occurred_at < ?
            GROUP BY i.id, i.code, i.name, i.type, i.item_group
            ORDER BY revenue DESC, i.code, i.id
            """.trimIndent(),
            SALE,
            accommodationId,
            from.sql(),
            until.sql(),
        )

    private companion object {
        val STOCK =
            RowMapper { r, _ ->
                StockFact(
                    r.getString("id"),
                    r.getString("code"),
                    r.getString("name"),
                    r.getString("unit"),
                    ItemGroup.valueOf(r.getString("item_group")),
                    r.getBoolean("is_active"),
                    r.getInt("stock"),
                    r.getInt("low_threshold"),
                    r.getLong("received"),
                    r.getLong("issued"),
                    r.getLong("consumed"),
                    r.getLong("last_unit_cost").takeUnless { r.wasNull() },
                )
            }

        val SALE =
            RowMapper { r, _ ->
                ServiceSaleFact(
                    r.getString("id"),
                    r.getString("code"),
                    r.getString("name"),
                    ItemType.valueOf(r.getString("type")),
                    ItemGroup.valueOf(r.getString("item_group")),
                    r.getLong("qty"),
                    r.getLong("revenue"),
                    r.getLong("orders"),
                    r.getLong("vat"),
                )
            }
    }
}
