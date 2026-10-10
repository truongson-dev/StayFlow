package com.diid.stayflow.inventory.application.service

import com.diid.stayflow.inventory.application.port.outbound.SupplierBalances
import com.diid.stayflow.inventory.application.result.SupplierResult
import com.diid.stayflow.inventory.domain.exception.missing
import com.diid.stayflow.inventory.domain.model.Supplier
import com.diid.stayflow.inventory.domain.port.outbound.SupplierRepository

/** Suppliers with their payable balance, which finance computes at read time. */
class SupplierDirectory(
    private val suppliers: SupplierRepository,
    private val balances: SupplierBalances,
) {
    fun require(
        accommodationId: String,
        id: String,
    ): Supplier = (if (id.isBlank()) null else suppliers.find(accommodationId, id)) ?: missing("Supplier not found")

    fun results(
        accommodationId: String,
        rows: List<Supplier>,
    ): List<SupplierResult> {
        val payables = if (rows.isEmpty()) emptyMap() else balances.payable(accommodationId, rows.map { it.id }.toSet())
        return rows.map { it.result(payables[it.id] ?: 0) }
    }

    fun result(supplier: Supplier) = results(supplier.accommodationId, listOf(supplier)).single()
}
