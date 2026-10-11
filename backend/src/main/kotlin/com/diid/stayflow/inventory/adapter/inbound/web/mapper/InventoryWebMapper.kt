package com.diid.stayflow.inventory.adapter.inbound.web.mapper

import com.diid.stayflow.inventory.adapter.inbound.web.response.CatalogItemResponse
import com.diid.stayflow.inventory.adapter.inbound.web.response.DocumentLineResponse
import com.diid.stayflow.inventory.adapter.inbound.web.response.DocumentPaymentResponse
import com.diid.stayflow.inventory.adapter.inbound.web.response.GuestCashResponse
import com.diid.stayflow.inventory.adapter.inbound.web.response.GuestItemResponse
import com.diid.stayflow.inventory.adapter.inbound.web.response.GuestOrderLineResponse
import com.diid.stayflow.inventory.adapter.inbound.web.response.GuestOrderPreviewResponse
import com.diid.stayflow.inventory.adapter.inbound.web.response.GuestOrderResponse
import com.diid.stayflow.inventory.adapter.inbound.web.response.InternalItemResponse
import com.diid.stayflow.inventory.adapter.inbound.web.response.InventoryActorResponse
import com.diid.stayflow.inventory.adapter.inbound.web.response.InventoryDocumentResponse
import com.diid.stayflow.inventory.adapter.inbound.web.response.InventoryPageResponse
import com.diid.stayflow.inventory.adapter.inbound.web.response.OrderItemResponse
import com.diid.stayflow.inventory.adapter.inbound.web.response.PendingGuestCashResponse
import com.diid.stayflow.inventory.adapter.inbound.web.response.ServiceOrderPreviewResponse
import com.diid.stayflow.inventory.adapter.inbound.web.response.ServiceOrderResponse
import com.diid.stayflow.inventory.adapter.inbound.web.response.StockMovementResponse
import com.diid.stayflow.inventory.adapter.inbound.web.response.SupplierResponse
import com.diid.stayflow.inventory.application.result.CatalogItemResult
import com.diid.stayflow.inventory.application.result.DocumentLineResult
import com.diid.stayflow.inventory.application.result.DocumentPaymentResult
import com.diid.stayflow.inventory.application.result.GuestItemResult
import com.diid.stayflow.inventory.application.result.GuestOrderPreviewResult
import com.diid.stayflow.inventory.application.result.GuestOrderResult
import com.diid.stayflow.inventory.application.result.InternalItemResult
import com.diid.stayflow.inventory.application.result.InventoryActorResult
import com.diid.stayflow.inventory.application.result.InventoryDocumentResult
import com.diid.stayflow.inventory.application.result.InventoryPageResult
import com.diid.stayflow.inventory.application.result.OrderItemResult
import com.diid.stayflow.inventory.application.result.PendingGuestCashResult
import com.diid.stayflow.inventory.application.result.ServiceOrderPreviewResult
import com.diid.stayflow.inventory.application.result.ServiceOrderResult
import com.diid.stayflow.inventory.application.result.StockMovementResult
import com.diid.stayflow.inventory.application.result.SupplierResult

internal fun <T, R> InventoryPageResult<T>.response(transform: (T) -> R) = InventoryPageResponse(items.map(transform), page, size, hasNext)

internal fun InventoryActorResult.response() = InventoryActorResponse(type, id)

internal fun SupplierResult.response() =
    SupplierResponse(id, code, name, phone, email, taxCode, address, note, active, payable, createdAt, updatedAt)

internal fun CatalogItemResult.response() =
    CatalogItemResponse(id, code, name, type, group, unit, price, hasVat, stock, lowThreshold, low, active, createdAt, updatedAt)

internal fun InternalItemResult.response() =
    InternalItemResponse(id, code, name, group, unit, stock, lowThreshold, low, active, createdAt, updatedAt)

internal fun DocumentLineResult.response() = DocumentLineResponse(id, itemId, qty, unitCost, lineTotal)

internal fun DocumentPaymentResult.response() = DocumentPaymentResponse(mode, method, dueDate)

internal fun InventoryDocumentResult.response() =
    InventoryDocumentResponse(
        id,
        code,
        type,
        store,
        status,
        supplierId,
        documentDate,
        payment?.response(),
        total,
        note,
        voidReason,
        lines.map { it.response() },
        createdBy.response(),
        postedBy?.response(),
        voidedBy?.response(),
        postedAt,
        voidedAt,
        createdAt,
        updatedAt,
    )

internal fun StockMovementResult.response() =
    StockMovementResponse(id, store, itemId, source, sourceId, qtyDelta, stockBefore, stockAfter, unitCost, note, createdAt)

internal fun OrderItemResult.response() = OrderItemResponse(id, itemId, itemName, qty, unitPrice, lineTotal)

internal fun ServiceOrderResult.response() =
    ServiceOrderResponse(
        id,
        code,
        type,
        bookingId,
        customerName,
        status,
        total,
        paymentMethod,
        cashEntryId,
        note,
        items.map { it.response() },
        version,
        createdBy.response(),
        servedAt,
        cancelledAt,
        cancelReason,
        createdAt,
        updatedAt,
        reservationId,
        taskId,
        settlement,
        cash?.let { GuestCashResponse(it.collectedBy, it.amount, it.collectedAt, it.paymentId, it.receivedAt) },
        bookingCode,
        guestName,
        reservationCode,
        roomCode,
        guestTotal,
    )

internal fun PendingGuestCashResult.response() =
    PendingGuestCashResponse(orderId, orderCode, bookingId, bookingCode, roomId, staffId, staffName, amount, collectedAt)

internal fun GuestItemResult.response() = GuestItemResponse(id, name, type, group, unit, price, remaining)

internal fun ServiceOrderPreviewResult.response() = ServiceOrderPreviewResponse(total, guestTotal)

internal fun GuestOrderPreviewResult.response() =
    GuestOrderPreviewResponse(items.map { GuestOrderLineResponse(it.itemId, it.itemName, it.qty, it.unitPrice, it.lineTotal) }, total)

internal fun GuestOrderResult.response() =
    GuestOrderResponse(
        id,
        code,
        type,
        status,
        settlement,
        taskId,
        total,
        note,
        items.map { GuestOrderLineResponse(it.itemId, it.itemName, it.qty, it.unitPrice, it.lineTotal) },
        servedAt,
        cancelledAt,
        cancelReason,
        createdAt,
    )
