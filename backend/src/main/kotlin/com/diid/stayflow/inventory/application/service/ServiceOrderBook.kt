package com.diid.stayflow.inventory.application.service

import com.diid.stayflow.inventory.domain.exception.conflict
import com.diid.stayflow.inventory.domain.exception.missing
import com.diid.stayflow.inventory.domain.model.PaymentMethod
import com.diid.stayflow.inventory.domain.model.ServiceOrder
import com.diid.stayflow.inventory.domain.model.ServiceSaleEntry
import com.diid.stayflow.inventory.domain.model.parseEnum
import com.diid.stayflow.inventory.domain.port.outbound.ServiceOrderRepository
import com.diid.stayflow.inventory.domain.port.outbound.ServiceSaleJournal

/** Loads orders under their row lock and writes them back only over the version that was read. */
class ServiceOrderBook(
    private val orders: ServiceOrderRepository,
    private val journal: ServiceSaleJournal,
) {
    fun lock(
        scope: InventoryScope,
        orderId: String,
    ): ServiceOrder = find(scope, orderId, lock = true)

    fun find(
        scope: InventoryScope,
        orderId: String,
        lock: Boolean = false,
    ): ServiceOrder = (if (orderId.isBlank()) null else orders.find(scope.id, orderId, lock)) ?: missing("Service order not found")

    fun save(
        order: ServiceOrder,
        read: ServiceOrder,
        replaceItems: Boolean = false,
    ) {
        if (!orders.update(order, read.version, replaceItems)) {
            conflict("The order changed; reload it", "INVENTORY_STALE_VERSION", mapOf("version" to read.version))
        }
        journal.append(ServiceSaleEntry.changes(read, order))
    }
}

internal fun paymentMethod(value: String?): PaymentMethod? = value?.let { parseEnum(PaymentMethod.entries, it, "paymentMethod") }
