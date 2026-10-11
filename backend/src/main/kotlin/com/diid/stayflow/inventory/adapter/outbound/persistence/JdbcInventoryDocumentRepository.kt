package com.diid.stayflow.inventory.adapter.outbound.persistence

import com.diid.stayflow.inventory.domain.model.DocumentFilter
import com.diid.stayflow.inventory.domain.model.DocumentHeader
import com.diid.stayflow.inventory.domain.model.DocumentLine
import com.diid.stayflow.inventory.domain.model.DocumentPayment
import com.diid.stayflow.inventory.domain.model.DocumentStatus
import com.diid.stayflow.inventory.domain.model.DocumentType
import com.diid.stayflow.inventory.domain.model.InventoryActorRef
import com.diid.stayflow.inventory.domain.model.InventoryDocument
import com.diid.stayflow.inventory.domain.model.InventoryPage
import com.diid.stayflow.inventory.domain.model.InventorySlice
import com.diid.stayflow.inventory.domain.model.InventoryStore
import com.diid.stayflow.inventory.domain.model.PaymentMethod
import com.diid.stayflow.inventory.domain.model.PaymentMode
import com.diid.stayflow.inventory.domain.port.outbound.InventoryDocumentRepository
import org.springframework.jdbc.core.JdbcTemplate
import org.springframework.jdbc.core.RowMapper
import java.sql.Date
import java.sql.ResultSet

class JdbcInventoryDocumentRepository(
    private val jdbc: JdbcTemplate,
) : InventoryDocumentRepository {
    override fun find(
        accommodationId: String,
        id: String,
        lock: Boolean,
    ): InventoryDocument? =
        withLines(
            accommodationId,
            jdbc.query("$SELECT WHERE accommodation_id = ? AND id = ?${if (lock) " FOR UPDATE" else ""}", HEADER, accommodationId, id),
        ).singleOrNull()

    override fun list(
        accommodationId: String,
        filter: DocumentFilter,
        page: InventoryPage,
    ): InventorySlice<InventoryDocument> {
        val where = InventoryWhere(accommodationId)
        filter.type?.let { where.and("type = ?", it.name) }
        filter.store?.let { where.and("store = ?", it.name) }
        filter.status?.let { where.and("status = ?", it.name) }
        val (sql, args) = where.page("document_date DESC, id DESC", page)
        val slice = InventorySlice.of(jdbc.query(SELECT + sql, HEADER, *args), page)
        return InventorySlice(withLines(accommodationId, slice.items), slice.page, slice.size, slice.hasNext)
    }

    override fun insert(document: InventoryDocument) {
        val header = document.header
        jdbc.update(
            "INSERT INTO inventory_documents (id, accommodation_id, code, type, store, status, supplier_id, document_date, " +
                "payment_mode, pay_method, due_date, total, note, void_reason, posted_at, voided_at, created_by_actor_type, " +
                "created_by_actor_id, posted_by_actor_type, posted_by_actor_id, voided_by_actor_type, voided_by_actor_id, " +
                "created_at, updated_at) " +
                "VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)",
            document.id,
            document.accommodationId,
            document.code,
            document.type.name,
            document.store.name,
            document.status.name,
            header.supplierId,
            Date.valueOf(header.documentDate),
            header.payment?.mode?.name,
            (header.payment as? DocumentPayment.Paid)?.method?.name,
            (header.payment as? DocumentPayment.Later)?.dueDate?.let(Date::valueOf),
            document.total,
            header.note,
            document.voidReason,
            document.postedAt.sqlOrNull(),
            document.voidedAt.sqlOrNull(),
            document.createdBy.type,
            document.createdBy.id,
            document.postedBy?.type,
            document.postedBy?.id,
            document.voidedBy?.type,
            document.voidedBy?.id,
            document.createdAt.sql(),
            document.updatedAt.sql(),
        )
        insertLines(document.store, document.lines)
    }

    override fun update(
        document: InventoryDocument,
        replaceLines: Boolean,
    ) {
        if (replaceLines) {
            jdbc.update(
                "DELETE FROM inventory_document_lines WHERE accommodation_id = ? AND document_id = ?",
                document.accommodationId,
                document.id,
            )
            insertLines(document.store, document.lines)
        }
        val header = document.header
        jdbc.update(
            "UPDATE inventory_documents SET status = ?, supplier_id = ?, document_date = ?, payment_mode = ?, pay_method = ?, " +
                "due_date = ?, total = ?, note = ?, void_reason = ?, posted_at = ?, voided_at = ?, " +
                "posted_by_actor_type = ?, posted_by_actor_id = ?, voided_by_actor_type = ?, voided_by_actor_id = ?, updated_at = ? WHERE accommodation_id = ? AND id = ?",
            document.status.name,
            header.supplierId,
            Date.valueOf(header.documentDate),
            header.payment?.mode?.name,
            (header.payment as? DocumentPayment.Paid)?.method?.name,
            (header.payment as? DocumentPayment.Later)?.dueDate?.let(Date::valueOf),
            document.total,
            header.note,
            document.voidReason,
            document.postedAt.sqlOrNull(),
            document.voidedAt.sqlOrNull(),
            document.postedBy?.type,
            document.postedBy?.id,
            document.voidedBy?.type,
            document.voidedBy?.id,
            document.updatedAt.sql(),
            document.accommodationId,
            document.id,
        )
    }

    /** A line references its item through the column of the document's [store]. */
    private fun insertLines(
        store: InventoryStore,
        lines: List<DocumentLine>,
    ) {
        jdbc.batchUpdate(
            "INSERT INTO inventory_document_lines (id, accommodation_id, document_id, ${storeColumn(store)}, qty, unit_cost, line_total, " +
                "created_at, stocktake_movement_count) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)",
            lines.map {
                arrayOf<Any?>(
                    it.id,
                    it.accommodationId,
                    it.documentId,
                    it.itemId,
                    it.qty,
                    it.unitCost,
                    it.lineTotal,
                    it.createdAt.sql(),
                    it.stocktakeMovementCount,
                )
            },
        )
    }

    private fun withLines(
        accommodationId: String,
        headers: List<Header>,
    ): List<InventoryDocument> {
        if (headers.isEmpty()) return emptyList()
        val lines =
            jdbc
                .query(
                    "SELECT id, accommodation_id, document_id, coalesce(item_id, internal_item_id) AS item_id, qty, unit_cost, " +
                        "line_total, created_at, stocktake_movement_count " +
                        "FROM inventory_document_lines WHERE accommodation_id = ? AND document_id = ANY (?) ORDER BY created_at, id",
                    LINE,
                    accommodationId,
                    headers.map { it.id }.toTypedArray(),
                ).groupBy { it.documentId }
        return headers.map { it.document(lines[it.id].orEmpty()) }
    }

    /** A document row before its lines are attached; the domain checks the whole document once they are. */
    private class Header(
        val id: String,
        private val row: (List<DocumentLine>) -> InventoryDocument,
    ) {
        fun document(lines: List<DocumentLine>) = row(lines)
    }

    private companion object {
        const val SELECT =
            "SELECT id, accommodation_id, code, type, store, status, supplier_id, document_date, payment_mode, pay_method, due_date, " +
                "total, note, void_reason, posted_at, voided_at, created_by_actor_type, created_by_actor_id, posted_by_actor_type, " +
                "posted_by_actor_id, voided_by_actor_type, voided_by_actor_id, created_at, updated_at FROM inventory_documents"

        fun ResultSet.actor(prefix: String) =
            getString("${prefix}_actor_type")?.let { InventoryActorRef(it, getString("${prefix}_actor_id")) }

        val HEADER =
            RowMapper { r, _ ->
                val id = r.getString("id")
                val accommodationId = r.getString("accommodation_id")
                val code = r.getString("code")
                val type = DocumentType.valueOf(r.getString("type"))
                val store = InventoryStore.valueOf(r.getString("store"))
                val status = DocumentStatus.valueOf(r.getString("status"))
                val header =
                    DocumentHeader(
                        r.getString("supplier_id"),
                        r.getDate("document_date").toLocalDate(),
                        r.getString("payment_mode")?.let {
                            DocumentPayment.of(
                                PaymentMode.valueOf(it),
                                r.getString("pay_method")?.let(PaymentMethod::valueOf),
                                r.getDate("due_date")?.toLocalDate(),
                            )
                        },
                        r.getString("note"),
                    )
                val total = r.getLong("total")
                val voidReason = r.getString("void_reason")
                val postedAt = r.instantOrNull("posted_at")
                val voidedAt = r.instantOrNull("voided_at")
                val createdBy = requireNotNull(r.actor("created_by"))
                val postedBy = r.actor("posted_by")
                val voidedBy = r.actor("voided_by")
                val createdAt = r.instant("created_at")
                val updatedAt = r.instant("updated_at")
                Header(id) { lines ->
                    InventoryDocument(
                        id,
                        accommodationId,
                        code,
                        type,
                        store,
                        status,
                        header,
                        total,
                        lines,
                        voidReason,
                        postedAt,
                        voidedAt,
                        createdBy,
                        postedBy,
                        voidedBy,
                        createdAt,
                        updatedAt,
                    )
                }
            }

        val LINE =
            RowMapper { r, _ ->
                DocumentLine(
                    r.getString("id"),
                    r.getString("accommodation_id"),
                    r.getString("document_id"),
                    r.getString("item_id"),
                    r.getInt("qty"),
                    r.getLong("unit_cost"),
                    r.getLong("line_total"),
                    r.instant("created_at"),
                    r.getLong("stocktake_movement_count").takeUnless { r.wasNull() },
                )
            }
    }
}
