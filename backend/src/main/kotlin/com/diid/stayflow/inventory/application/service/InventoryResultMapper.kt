package com.diid.stayflow.inventory.application.service

import com.diid.stayflow.inventory.application.result.CatalogItemResult
import com.diid.stayflow.inventory.application.result.DocumentLineResult
import com.diid.stayflow.inventory.application.result.DocumentPaymentResult
import com.diid.stayflow.inventory.application.result.GuestCashResult
import com.diid.stayflow.inventory.application.result.GuestItemResult
import com.diid.stayflow.inventory.application.result.GuestOrderLineResult
import com.diid.stayflow.inventory.application.result.GuestOrderResult
import com.diid.stayflow.inventory.application.result.InternalItemResult
import com.diid.stayflow.inventory.application.result.InventoryActorResult
import com.diid.stayflow.inventory.application.result.InventoryDocumentResult
import com.diid.stayflow.inventory.application.result.InventoryPageResult
import com.diid.stayflow.inventory.application.result.OrderItemResult
import com.diid.stayflow.inventory.application.result.ServiceOrderResult
import com.diid.stayflow.inventory.application.result.ServiceSaleFactResult
import com.diid.stayflow.inventory.application.result.StockFactResult
import com.diid.stayflow.inventory.application.result.StockMovementResult
import com.diid.stayflow.inventory.application.result.SupplierResult
import com.diid.stayflow.inventory.domain.model.CatalogItem
import com.diid.stayflow.inventory.domain.model.DocumentLine
import com.diid.stayflow.inventory.domain.model.DocumentPayment
import com.diid.stayflow.inventory.domain.model.GuestPrice
import com.diid.stayflow.inventory.domain.model.InternalItem
import com.diid.stayflow.inventory.domain.model.InventoryActorRef
import com.diid.stayflow.inventory.domain.model.InventoryDocument
import com.diid.stayflow.inventory.domain.model.InventorySlice
import com.diid.stayflow.inventory.domain.model.OrderItem
import com.diid.stayflow.inventory.domain.model.ServiceOrder
import com.diid.stayflow.inventory.domain.model.ServiceSaleFact
import com.diid.stayflow.inventory.domain.model.StockFact
import com.diid.stayflow.inventory.domain.model.StockMovement
import com.diid.stayflow.inventory.domain.model.Supplier

internal fun <T, R> InventorySlice<T>.result(transform: (T) -> R) = InventoryPageResult(items.map(transform), page, size, hasNext)

internal fun InventoryActorRef.result() = InventoryActorResult(type, id)

internal fun Supplier.result(payable: Long) =
    SupplierResult(
        id,
        code,
        details.name,
        details.phone,
        details.email,
        details.taxCode,
        details.address,
        details.note,
        active,
        payable,
        createdAt,
        updatedAt,
    )

internal fun CatalogItem.result() =
    CatalogItemResult(
        id,
        code,
        details.name,
        type.name,
        details.group.name,
        details.unit,
        details.price,
        details.hasVat,
        stock,
        details.lowThreshold,
        low,
        active,
        createdAt,
        updatedAt,
    )

internal fun InternalItem.result() =
    InternalItemResult(
        id,
        code,
        details.name,
        details.group.name,
        details.unit,
        stock,
        details.lowThreshold,
        low,
        active,
        createdAt,
        updatedAt,
    )

internal fun DocumentLine.result() = DocumentLineResult(id, itemId, qty, unitCost, lineTotal)

internal fun DocumentPayment.result() =
    when (this) {
        is DocumentPayment.Paid -> DocumentPaymentResult(mode.name, method.name, null)
        is DocumentPayment.Later -> DocumentPaymentResult(mode.name, null, dueDate)
    }

internal fun InventoryDocument.result() =
    InventoryDocumentResult(
        id,
        code,
        type.name,
        store.name,
        status.name,
        header.supplierId,
        header.documentDate,
        header.payment?.result(),
        total,
        header.note,
        voidReason,
        lines.map { it.result() },
        createdBy.result(),
        postedBy?.result(),
        voidedBy?.result(),
        postedAt,
        voidedAt,
        createdAt,
        updatedAt,
    )

internal fun StockMovement.result() =
    StockMovementResult(id, store.name, itemId, source.name, sourceId, qtyDelta, stockBefore, stockAfter, unitCost, note, createdAt)

internal fun OrderItem.result() = OrderItemResult(id, itemId, itemName, qty, unitPrice, lineTotal)

internal fun ServiceOrder.result() =
    ServiceOrderResult(
        id,
        code,
        type.name,
        bookingId,
        customerName,
        status.name,
        total,
        paymentMethod?.name,
        cashEntryId,
        note,
        items.map { it.result() },
        version,
        createdBy.result(),
        servedAt,
        cancelledAt,
        cancelReason,
        createdAt,
        updatedAt,
        reservationId,
        guest?.taskId,
        guest?.settlement?.name,
        guest?.cash?.let { GuestCashResult(it.collectedBy, it.amount, it.collectedAt, it.paymentId, it.receivedAt) },
        guestTotal = guestTotal(),
    )

internal fun CatalogItem.guestResult(vatPercent: Int) =
    GuestItemResult(
        id,
        details.name,
        type.name,
        details.group.name,
        details.unit,
        GuestPrice.of(details.price, details.hasVat, vatPercent),
        stock.takeIf { low },
    )

internal fun OrderItem.guestResult(vatPercent: Int) =
    GuestOrderLineResult(itemId, itemName, qty, GuestPrice.of(unitPrice, hasVat, vatPercent), GuestPrice.of(lineTotal, hasVat, vatPercent))

internal fun ServiceOrder.guestResult(): GuestOrderResult {
    val guest = guest ?: error("Not a guest order")
    return GuestOrderResult(
        id,
        code,
        type.name,
        status.name,
        guest.settlement.name,
        guest.taskId,
        guestTotal(),
        note,
        items.map { it.guestResult(vatPercent ?: 0) },
        servedAt,
        cancelledAt,
        cancelReason,
        createdAt,
    )
}

internal fun StockFact.result() =
    StockFactResult(
        itemId,
        code,
        name,
        unit,
        group.name,
        active,
        stock,
        lowThreshold,
        stock <= lowThreshold,
        received,
        issued,
        consumed,
        lastUnitCost,
    )

internal fun ServiceSaleFact.result() = ServiceSaleFactResult(itemId, code, name, type.name, group.name, qty, revenue, orders, vat)
