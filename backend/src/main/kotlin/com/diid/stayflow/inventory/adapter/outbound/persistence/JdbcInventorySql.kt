package com.diid.stayflow.inventory.adapter.outbound.persistence

import com.diid.stayflow.inventory.domain.model.InventoryPage
import com.diid.stayflow.inventory.domain.model.InventoryStore
import java.sql.ResultSet
import java.sql.Timestamp
import java.time.Instant
import java.util.Locale

/** A `WHERE` clause built from optional filters, always starting with the accommodation. */
internal class InventoryWhere(
    accommodationId: String,
    column: String = "accommodation_id",
) {
    private val sql = StringBuilder(" WHERE $column = ?")
    val args = mutableListOf<Any>(accommodationId)

    fun and(
        clause: String,
        vararg values: Any,
    ) {
        sql.append(" AND ").append(clause)
        args.addAll(values)
    }

    /** Case-insensitive contains over [columns]. */
    fun search(
        text: String,
        vararg columns: String,
    ) {
        val pattern =
            "%" +
                text
                    .lowercase(Locale.ROOT)
                    .replace("\\", "\\\\")
                    .replace("%", "\\%")
                    .replace("_", "\\_") + "%"
        and(columns.joinToString(" OR ", "(", ")") { "lower(coalesce($it, '')) LIKE ? ESCAPE '\\'" }, *Array(columns.size) { pattern })
    }

    /** `ORDER BY`, then one row past the page so the slice knows whether another page follows. */
    fun page(
        order: String,
        window: InventoryPage,
    ): Pair<String, Array<Any>> = "$sql ORDER BY $order LIMIT ? OFFSET ?" to (args + (window.size + 1) + window.offset).toTypedArray()
}

internal fun ResultSet.instant(column: String): Instant = getTimestamp(column).toInstant()

internal fun ResultSet.instantOrNull(column: String): Instant? = getTimestamp(column)?.toInstant()

internal fun ResultSet.intOrNull(column: String): Int? = getInt(column).takeUnless { wasNull() }

internal fun Instant.sql(): Timestamp = Timestamp.from(this)

internal fun Instant?.sqlOrNull(): Timestamp? = this?.let(Timestamp::from)

/** The line or movement column that references an item of [store]. */
internal fun storeColumn(store: InventoryStore) =
    when (store) {
        InventoryStore.FRONT -> "item_id"
        InventoryStore.INTERNAL -> "internal_item_id"
    }
