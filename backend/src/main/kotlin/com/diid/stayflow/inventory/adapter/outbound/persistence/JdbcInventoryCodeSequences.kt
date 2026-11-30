package com.diid.stayflow.inventory.adapter.outbound.persistence

import com.diid.stayflow.inventory.application.port.outbound.InventoryCodeKind
import com.diid.stayflow.inventory.application.port.outbound.InventoryCodeSequences
import org.springframework.jdbc.core.JdbcTemplate

class JdbcInventoryCodeSequences(
    private val jdbc: JdbcTemplate,
) : InventoryCodeSequences {
    override fun last(
        accommodationId: String,
        kind: InventoryCodeKind,
        prefix: String,
    ): Int? {
        val table =
            when (kind) {
                InventoryCodeKind.SUPPLIER -> "suppliers"
                InventoryCodeKind.ITEM -> "catalog_items"
                InventoryCodeKind.INTERNAL_ITEM -> "internal_items"
                InventoryCodeKind.DOCUMENT -> "inventory_documents"
                InventoryCodeKind.SERVICE_ORDER -> "service_orders"
            }
        return jdbc.queryForObject(
            "SELECT max(substring(code from ?)::int) FROM $table WHERE accommodation_id = ? AND code LIKE ? " +
                "AND substring(code from ?) ~ '^[0-9]+$'",
            Int::class.javaObjectType,
            prefix.length + 1,
            accommodationId,
            "$prefix%",
            prefix.length + 1,
        )
    }
}
