package com.diid.stayflow.inventory.application.command

import java.time.LocalDate

/** Authenticated caller of the inventory HTTP API. */
data class InventoryActor(
    val type: String,
    val id: String,
    val accommodationId: String?,
)

/** A PATCH field that was sent; `value = null` clears it. */
data class FieldUpdate<T>(
    val value: T,
)

data class CreateSupplierCommand(
    val accommodationId: String,
    val name: String?,
    val phone: String?,
    val email: String?,
    val taxCode: String?,
    val address: String?,
    val note: String?,
)

/** Absent fields keep the stored value; `isActive = false` is the supplier delete. */
data class UpdateSupplierCommand(
    val accommodationId: String,
    val supplierId: String,
    val name: String?,
    val phone: FieldUpdate<String?>?,
    val email: FieldUpdate<String?>?,
    val taxCode: FieldUpdate<String?>?,
    val address: FieldUpdate<String?>?,
    val note: FieldUpdate<String?>?,
    val active: Boolean?,
)

/** Stock starts at 0 and only moves through documents and served orders; a blank [hasVat] means subject to VAT. */
data class CreateItemCommand(
    val accommodationId: String,
    val name: String?,
    val type: String,
    val group: String,
    val unit: String?,
    val price: Long,
    val hasVat: Boolean?,
    val lowThreshold: Int?,
)

/** `type` and `stock` are not editable. */
data class UpdateItemCommand(
    val accommodationId: String,
    val itemId: String,
    val name: String?,
    val group: String?,
    val unit: String?,
    val price: Long?,
    val hasVat: Boolean?,
    val lowThreshold: Int?,
    val active: Boolean?,
)

/** Stock starts at 0 and only moves through INTERNAL documents. */
data class CreateInternalItemCommand(
    val accommodationId: String,
    val name: String?,
    val group: String,
    val unit: String?,
    val lowThreshold: Int?,
)

/** `stock` is not editable. */
data class UpdateInternalItemCommand(
    val accommodationId: String,
    val itemId: String,
    val name: String?,
    val group: String?,
    val unit: String?,
    val lowThreshold: Int?,
    val active: Boolean?,
)

data class DocumentLineCommand(
    val itemId: String,
    val qty: Int,
    val unitCost: Long?,
)

/** How a receipt is paid as requested: `mode` PAID names its `method`; LATER may name the `dueDate`. */
data class DocumentPaymentCommand(
    val mode: String,
    val method: String?,
    val dueDate: LocalDate?,
)

/** `documentDate` defaults to today's business date; `store` to FRONT. */
data class CreateDocumentCommand(
    val accommodationId: String,
    val type: String,
    val store: String?,
    val supplierId: String?,
    val documentDate: LocalDate?,
    val payment: DocumentPaymentCommand?,
    val note: String?,
    val lines: List<DocumentLineCommand>,
)

/** Drafts only; absent fields keep the stored value and `lines` replaces every line. */
data class UpdateDocumentCommand(
    val accommodationId: String,
    val documentId: String,
    val supplierId: FieldUpdate<String?>?,
    val documentDate: LocalDate?,
    val payment: FieldUpdate<DocumentPaymentCommand?>?,
    val note: FieldUpdate<String?>?,
    val lines: List<DocumentLineCommand>?,
    val recounted: Boolean? = null,
)

data class PostDocumentCommand(
    val accommodationId: String,
    val documentId: String,
)

data class VoidDocumentCommand(
    val accommodationId: String,
    val documentId: String,
    val reason: String?,
)

data class OrderItemCommand(
    val itemId: String,
    val qty: Int,
)

/** No booking = walk-in (needs `customerName`). `serveNow` serves at once and pays a walk-in order with `paymentMethod`. */
data class CreateServiceOrderCommand(
    val accommodationId: String,
    val type: String,
    val bookingId: String?,
    val customerName: String?,
    val note: String?,
    val serveNow: Boolean?,
    val paymentMethod: String?,
    val items: List<OrderItemCommand>,
    /** Required when the order is served at once (it charges the folio or records the payment). */
    val idempotencyKey: String? = null,
    val reservationId: String? = null,
)

/** `version` must match the stored order; absent `note` / `items` keep the stored value. */
data class UpdateServiceOrderCommand(
    val accommodationId: String,
    val orderId: String,
    val version: Long,
    val note: FieldUpdate<String?>?,
    val items: List<OrderItemCommand>?,
    val stockDisposition: OrderStockDispositionCommand? = null,
)

data class ChangeServiceOrderStatusCommand(
    val accommodationId: String,
    val orderId: String,
    val status: String,
    val paymentMethod: String?,
    /** Required when a walk-in order is served (it records the payment). */
    val idempotencyKey: String? = null,
)

data class CancelServiceOrderCommand(
    val accommodationId: String,
    val orderId: String,
    val reason: String?,
    val stockDisposition: OrderStockDispositionCommand? = null,
)

data class OrderStockDispositionItemCommand(
    val itemId: String,
    val returnedQty: Int,
    val consumedQty: Int,
    val wastedQty: Int,
)

data class OrderStockDispositionCommand(
    val reason: String,
    val items: List<OrderStockDispositionItemCommand>,
)

/**
 * A guest orders for their own stay; `settlement` is `CASH` (paid to the housekeeper on delivery) or `ROOM`. The
 * `Idempotency-Key` makes a retry return the order already placed; the process fields are the guest's analytic case.
 */
data class PlaceGuestOrderCommand(
    val accommodationId: String,
    val settlement: String?,
    val note: String?,
    val items: List<OrderItemCommand>,
    val idempotencyKey: String?,
    val caseId: String? = null,
    val expectedTotal: Long? = null,
)

/**
 * The guest order delivered by task [taskId]; [actorType]/[actorId] acted on the task. [cashCollected] is the
 * housekeeper's answer when a cash order is delivered.
 */
data class GuestOrderTaskCommand(
    val accommodationId: String,
    val taskId: String,
    val actorType: String,
    val actorId: String,
    val cashCollected: Boolean? = null,
    /** Why reception closed the request; a guest cancelling it needs none. */
    val reason: String? = null,
)

/** Reception received the cash a housekeeper collected for guest order [orderId]. */
data class ReceiveGuestCashCommand(
    val accommodationId: String,
    val orderId: String,
)
