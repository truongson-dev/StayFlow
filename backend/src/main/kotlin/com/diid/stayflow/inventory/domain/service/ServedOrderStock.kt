package com.diid.stayflow.inventory.domain.service

import com.diid.stayflow.inventory.domain.exception.invalidField
import com.diid.stayflow.inventory.domain.model.OrderStockDisposition

/** Reconcile only quantity deltas. Retained units never leave/return again when a price or note changes. */
object ServedOrderStock {
    data class Plan(
        val issue: Map<String, Int>,
        val returnToStock: Map<String, Int>,
    )

    fun plan(
        before: Map<String, Int>,
        after: Map<String, Int>,
        goods: Set<String>,
        disposition: OrderStockDisposition?,
    ): Plan {
        if ((before.values + after.values).any { it < 0 }) {
            invalidField("items.qty", "Quantity cannot be negative")
        }
        val affected = (before.keys + after.keys).intersect(goods)
        val removed = affected.associateWith { (before[it] ?: 0) - (after[it] ?: 0) }.filterValues { it > 0 }
        val issued = affected.associateWith { (after[it] ?: 0) - (before[it] ?: 0) }.filterValues { it > 0 }
        val outcomes = disposition?.items?.associateBy { it.itemId }.orEmpty()
        if (outcomes.keys != removed.keys || outcomes.any { (id, line) -> line.total != removed.getValue(id).toLong() }) {
            invalidField("stockDisposition", "Account for every removed goods unit as returned, consumed, or wasted")
        }
        return Plan(issued, outcomes.mapValues { it.value.returnedQty }.filterValues { it > 0 })
    }
}
