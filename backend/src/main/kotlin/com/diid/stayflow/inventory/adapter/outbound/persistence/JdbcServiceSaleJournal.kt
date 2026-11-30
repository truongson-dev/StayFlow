package com.diid.stayflow.inventory.adapter.outbound.persistence

import com.diid.stayflow.inventory.domain.model.ServiceSaleEntry
import com.diid.stayflow.inventory.domain.port.outbound.ServiceSaleJournal
import org.springframework.jdbc.core.JdbcTemplate

class JdbcServiceSaleJournal(
    private val jdbc: JdbcTemplate,
) : ServiceSaleJournal {
    override fun append(entries: List<ServiceSaleEntry>) {
        if (entries.isEmpty()) return
        jdbc.batchUpdate(
            "INSERT INTO inventory_service_sale_entries " +
                "(accommodation_id, order_id, order_version, item_id, qty_delta, revenue_delta, occurred_at, vat_delta) " +
                "VALUES (?, ?, ?, ?, ?, ?, ?, ?)",
            entries.map {
                arrayOf<Any>(
                    it.accommodationId,
                    it.orderId,
                    it.orderVersion,
                    it.itemId,
                    it.qtyDelta,
                    it.revenueDelta,
                    it.occurredAt.sql(),
                    it.vatDelta,
                )
            },
        )
    }
}
