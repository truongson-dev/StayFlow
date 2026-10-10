package com.diid.stayflow.inventory.domain.model

import java.time.Instant

/** Signed pre-VAT revenue and its VAT recognized by an order revision; previous business days are never rewritten. */
data class ServiceSaleEntry(
    val accommodationId: String,
    val orderId: String,
    val orderVersion: Long,
    val itemId: String,
    val qtyDelta: Long,
    val revenueDelta: Long,
    val occurredAt: Instant,
    val vatDelta: Long = 0,
) {
    private data class Sold(
        val qty: Long = 0,
        val revenue: Long = 0,
        val vat: Long = 0,
    )

    companion object {
        fun changes(
            before: ServiceOrder?,
            after: ServiceOrder,
        ): List<ServiceSaleEntry> {
            fun amounts(order: ServiceOrder?): Map<String, Sold> =
                if (order?.status != OrderStatus.SERVED) {
                    emptyMap()
                } else {
                    val vat = order.vatByItem()
                    order.items.groupBy { it.itemId }.mapValues { (item, lines) ->
                        Sold(
                            lines.fold(0L) { sum, line -> Math.addExact(sum, line.qty.toLong()) },
                            lines.fold(0L) { sum, line -> Math.addExact(sum, line.lineTotal) },
                            vat[item] ?: 0L,
                        )
                    }
                }
            val previous = amounts(before)
            val current = amounts(after)
            return (previous.keys + current.keys).sorted().mapNotNull { item ->
                val old = previous[item] ?: Sold()
                val next = current[item] ?: Sold()
                val qty = Math.subtractExact(next.qty, old.qty)
                val revenue = Math.subtractExact(next.revenue, old.revenue)
                val vat = Math.subtractExact(next.vat, old.vat)
                if (qty == 0L && revenue == 0L && vat == 0L) {
                    null
                } else {
                    ServiceSaleEntry(
                        after.accommodationId,
                        after.id,
                        after.version,
                        item,
                        qty,
                        revenue,
                        if (before?.status != OrderStatus.SERVED && after.status == OrderStatus.SERVED) {
                            requireNotNull(after.servedAt)
                        } else {
                            after.updatedAt
                        },
                        vat,
                    )
                }
            }
        }
    }
}
