package com.diid.stayflow.inventory.adapter.outbound.persistence

import com.diid.stayflow.inventory.domain.model.InventoryPage
import com.diid.stayflow.inventory.domain.model.InventorySlice
import com.diid.stayflow.inventory.domain.model.Supplier
import com.diid.stayflow.inventory.domain.model.SupplierDetails
import com.diid.stayflow.inventory.domain.model.SupplierFilter
import com.diid.stayflow.inventory.domain.port.outbound.SupplierRepository
import org.springframework.jdbc.core.JdbcTemplate
import org.springframework.jdbc.core.RowMapper

class JdbcSupplierRepository(
    private val jdbc: JdbcTemplate,
) : SupplierRepository {
    override fun find(
        accommodationId: String,
        id: String,
        lock: Boolean,
    ): Supplier? =
        jdbc
            .query(
                "$SELECT WHERE accommodation_id = ? AND id = ?" + if (lock) " FOR UPDATE" else "",
                ROW,
                accommodationId,
                id,
            ).singleOrNull()

    override fun list(
        accommodationId: String,
        filter: SupplierFilter,
        page: InventoryPage,
    ): InventorySlice<Supplier> {
        val where = InventoryWhere(accommodationId)
        filter.q?.let { where.search(it, "code", "name", "phone") }
        filter.active?.let { where.and("is_active = ?", it) }
        val (sql, args) = where.page("code, id", page)
        return InventorySlice.of(jdbc.query(SELECT + sql, ROW, *args), page)
    }

    override fun insert(supplier: Supplier) {
        val details = supplier.details
        jdbc.update(
            "INSERT INTO suppliers (id, accommodation_id, code, name, phone, email, tax_code, address, note, is_active, " +
                "created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)",
            supplier.id,
            supplier.accommodationId,
            supplier.code,
            details.name,
            details.phone,
            details.email,
            details.taxCode,
            details.address,
            details.note,
            supplier.active,
            supplier.createdAt.sql(),
            supplier.updatedAt.sql(),
        )
    }

    override fun update(supplier: Supplier) {
        val details = supplier.details
        jdbc.update(
            "UPDATE suppliers SET name = ?, phone = ?, email = ?, tax_code = ?, address = ?, note = ?, is_active = ?, updated_at = ? " +
                "WHERE accommodation_id = ? AND id = ?",
            details.name,
            details.phone,
            details.email,
            details.taxCode,
            details.address,
            details.note,
            supplier.active,
            supplier.updatedAt.sql(),
            supplier.accommodationId,
            supplier.id,
        )
    }

    private companion object {
        const val SELECT =
            "SELECT id, accommodation_id, code, name, phone, email, tax_code, address, note, is_active, created_at, updated_at FROM suppliers"

        val ROW =
            RowMapper { r, _ ->
                Supplier(
                    r.getString("id"),
                    r.getString("accommodation_id"),
                    r.getString("code"),
                    SupplierDetails(
                        r.getString("name"),
                        r.getString("phone"),
                        r.getString("email"),
                        r.getString("tax_code"),
                        r.getString("address"),
                        r.getString("note"),
                    ),
                    r.getBoolean("is_active"),
                    r.instant("created_at"),
                    r.instant("updated_at"),
                )
            }
    }
}
