package com.diid.stayflow.inventory.application.result

import java.time.Instant
import java.time.LocalDate

data class InventoryPageResult<T>(
    val items: List<T>,
    val page: Int,
    val size: Int,
    val hasNext: Boolean,
)

data class InventoryActorResult(
    val type: String,
    val id: String,
)

/** [payable] is Σ of the supplier's unsettled AP debts, read from finance at request time. */
data class SupplierResult(
    val id: String,
    val code: String,
    val name: String,
    val phone: String?,
    val email: String?,
    val taxCode: String?,
    val address: String?,
    val note: String?,
    val active: Boolean,
    val payable: Long,
    val createdAt: Instant,
    val updatedAt: Instant,
)

data class CatalogItemResult(
    val id: String,
    val code: String,
    val name: String,
    val type: String,
    val group: String,
    val unit: String,
    val price: Long,
    val hasVat: Boolean,
    val stock: Int,
    val lowThreshold: Int,
    val low: Boolean,
    val active: Boolean,
    val createdAt: Instant,
    val updatedAt: Instant,
)

data class InternalItemResult(
    val id: String,
    val code: String,
    val name: String,
    val group: String,
    val unit: String,
    val stock: Int,
    val lowThreshold: Int,
    val low: Boolean,
    val active: Boolean,
    val createdAt: Instant,
    val updatedAt: Instant,
)

data class DocumentLineResult(
    val id: String,
    val itemId: String,
    val qty: Int,
    val unitCost: Long,
    val lineTotal: Long,
)

data class DocumentPaymentResult(
    val mode: String,
    val method: String?,
    val dueDate: LocalDate?,
)

data class InventoryDocumentResult(
    val id: String,
    val code: String,
    val type: String,
    val store: String,
    val status: String,
    val supplierId: String?,
    val documentDate: LocalDate,
    val payment: DocumentPaymentResult?,
    val total: Long,
    val note: String?,
    val voidReason: String?,
    val lines: List<DocumentLineResult>,
    val createdBy: InventoryActorResult,
    val postedBy: InventoryActorResult?,
    val voidedBy: InventoryActorResult?,
    val postedAt: Instant?,
    val voidedAt: Instant?,
    val createdAt: Instant,
    val updatedAt: Instant,
)

data class StockMovementResult(
    val id: String,
    val store: String,
    val itemId: String,
    val source: String,
    val sourceId: String,
    val qtyDelta: Int,
    val stockBefore: Int,
    val stockAfter: Int,
    val unitCost: Long,
    val note: String?,
    val createdAt: Instant,
)

data class OrderItemResult(
    val id: String,
    val itemId: String,
    val itemName: String,
    val qty: Int,
    val unitPrice: Long,
    val lineTotal: Long,
)

data class ServiceOrderResult(
    val id: String,
    val code: String,
    val type: String,
    val bookingId: String?,
    val customerName: String?,
    val status: String,
    val total: Long,
    val paymentMethod: String?,
    val cashEntryId: String?,
    val note: String?,
    val items: List<OrderItemResult>,
    val version: Long,
    val createdBy: InventoryActorResult,
    val servedAt: Instant?,
    val cancelledAt: Instant?,
    val cancelReason: String?,
    val createdAt: Instant,
    val updatedAt: Instant,
    /** Set for a guest's own order: its stay, its delivery task and `CASH` or `ROOM`. */
    val reservationId: String? = null,
    val taskId: String? = null,
    val settlement: String? = null,
    val cash: GuestCashResult? = null,
    /**
     * For an order charged to a booking: its code and booker's name, read from Booking and Guest when the order is
     * read. A native stay uses its primary guest; [customerName] stays the POS customer's own name.
     */
    val bookingCode: String? = null,
    val guestName: String? = null,
    val reservationCode: String? = null,
    val roomCode: String? = null,
    /** What the guest pays, VAT added. The desk collects it on a walk-in sale; [total] stays before VAT. */
    val guestTotal: Long,
)

/** The cash housekeeper [collectedBy] took for a guest order; [paymentId] is set once reception received it. */
data class GuestCashResult(
    val collectedBy: String,
    val amount: Long,
    val collectedAt: Instant,
    val paymentId: String?,
    val receivedAt: Instant?,
)

/**
 * Guest order cash a housekeeper still holds for reception: who ([staffName] is null for a staff member who is gone),
 * how much (VAT included) and for which stay ([roomId] null once the stay is unknown).
 */
data class PendingGuestCashResult(
    val orderId: String,
    val orderCode: String,
    val bookingId: String?,
    val bookingCode: String?,
    val roomId: String?,
    val staffId: String,
    val staffName: String?,
    val amount: Long,
    val collectedAt: Instant,
)

/** An order of a booking not yet served nor cancelled, oldest first; [settlement] is null for a desk order. */
data class OpenBookingOrderResult(
    val orderId: String,
    val orderCode: String,
    val status: String,
    val settlement: String?,
)

/**
 * A catalog item as a guest sees it: [price] includes VAT. [remaining] is shown only for goods at or below their
 * low-stock threshold (0 = sold out); a service has none.
 */
data class GuestItemResult(
    val id: String,
    val name: String,
    val type: String,
    val group: String,
    val unit: String,
    val price: Long,
    val remaining: Int?,
)

/** Prices include VAT; [total] is what the folio will hold for the order. */
data class GuestOrderLineResult(
    val itemId: String,
    val itemName: String,
    val qty: Int,
    val unitPrice: Long,
    val lineTotal: Long,
)

data class GuestOrderResult(
    val id: String,
    val code: String,
    val type: String,
    val status: String,
    val settlement: String,
    val taskId: String,
    val total: Long,
    val note: String?,
    val items: List<GuestOrderLineResult>,
    val servedAt: Instant?,
    val cancelledAt: Instant?,
    val cancelReason: String?,
    val createdAt: Instant,
)

/** See the inventory report of contract 08: stock value = `stock × lastUnitCost`. */
data class StockFactResult(
    val itemId: String,
    val code: String,
    val name: String,
    val unit: String,
    val group: String,
    val active: Boolean,
    val stock: Int,
    val lowThreshold: Int,
    val low: Boolean,
    val received: Long,
    val issued: Long,
    val consumed: Long,
    val lastUnitCost: Long?,
)

data class StockFactsResult(
    val accommodationId: String,
    val from: LocalDate,
    val to: LocalDate,
    val items: List<StockFactResult>,
)

data class ServiceSaleFactResult(
    val itemId: String,
    val code: String,
    val name: String,
    val type: String,
    val group: String,
    val qty: Long,
    val revenue: Long,
    val orders: Long,
    val vat: Long = 0,
)

data class ServiceSalesFactsResult(
    val accommodationId: String,
    val from: LocalDate,
    val to: LocalDate,
    val items: List<ServiceSaleFactResult>,
)
