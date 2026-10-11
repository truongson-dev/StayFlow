package com.diid.stayflow.inventory.adapter.inbound.web.response

import com.fasterxml.jackson.annotation.JsonInclude
import java.time.Instant
import java.time.LocalDate

data class InventoryPageResponse<T>(
    val items: List<T>,
    val page: Int,
    val size: Int,
    val hasNext: Boolean,
)

data class InventoryActorResponse(
    val type: String,
    val id: String,
)

data class SupplierResponse(
    val id: String,
    val code: String,
    val name: String,
    val phone: String?,
    val email: String?,
    val taxCode: String?,
    val address: String?,
    val note: String?,
    val isActive: Boolean,
    val payable: Long,
    val createdAt: Instant,
    val updatedAt: Instant,
)

data class CatalogItemResponse(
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
    val isActive: Boolean,
    val createdAt: Instant,
    val updatedAt: Instant,
)

data class InternalItemResponse(
    val id: String,
    val code: String,
    val name: String,
    val group: String,
    val unit: String,
    val stock: Int,
    val lowThreshold: Int,
    val low: Boolean,
    val isActive: Boolean,
    val createdAt: Instant,
    val updatedAt: Instant,
)

data class DocumentLineResponse(
    val id: String,
    val itemId: String,
    val qty: Int,
    val unitCost: Long,
    val lineTotal: Long,
)

data class DocumentPaymentResponse(
    val mode: String,
    val method: String?,
    val dueDate: LocalDate?,
)

data class InventoryDocumentResponse(
    val id: String,
    val code: String,
    val type: String,
    val store: String,
    val status: String,
    val supplierId: String?,
    val documentDate: LocalDate,
    val payment: DocumentPaymentResponse?,
    val total: Long,
    val note: String?,
    val voidReason: String?,
    val lines: List<DocumentLineResponse>,
    val createdBy: InventoryActorResponse,
    val postedBy: InventoryActorResponse?,
    val voidedBy: InventoryActorResponse?,
    val postedAt: Instant?,
    val voidedAt: Instant?,
    val createdAt: Instant,
    val updatedAt: Instant,
)

data class StockMovementResponse(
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

data class OrderItemResponse(
    val id: String,
    val itemId: String,
    val itemName: String,
    val qty: Int,
    val unitPrice: Long,
    val lineTotal: Long,
)

data class ServiceOrderResponse(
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
    val items: List<OrderItemResponse>,
    val version: Long,
    val createdBy: InventoryActorResponse,
    val servedAt: Instant?,
    val cancelledAt: Instant?,
    val cancelReason: String?,
    val createdAt: Instant,
    val updatedAt: Instant,
    val reservationId: String?,
    val taskId: String?,
    val settlement: String?,
    val cash: GuestCashResponse?,
    /** Booking reference, plus booker or native stay primary guest, read at display time. */
    val bookingCode: String?,
    val guestName: String?,
    val reservationCode: String? = null,
    val roomCode: String? = null,
    val guestTotal: Long,
)

data class GuestCashResponse(
    val collectedBy: String,
    val amount: Long,
    val collectedAt: Instant,
    val paymentId: String?,
    val receivedAt: Instant?,
)

data class PendingGuestCashResponse(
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

data class GuestItemResponse(
    val id: String,
    val name: String,
    val type: String,
    val group: String,
    val unit: String,
    val price: Long,
    val remaining: Int?,
)

data class GuestOrderLineResponse(
    val itemId: String,
    val itemName: String,
    val qty: Int,
    val unitPrice: Long,
    val lineTotal: Long,
)

data class ServiceOrderPreviewResponse(
    val total: Long,
    val guestTotal: Long,
)

data class GuestOrderPreviewResponse(
    val items: List<GuestOrderLineResponse>,
    val total: Long,
)

data class GuestOrderResponse(
    val id: String,
    val code: String,
    val type: String,
    val status: String,
    val settlement: String,
    val taskId: String,
    val total: Long,
    val note: String?,
    val items: List<GuestOrderLineResponse>,
    val servedAt: Instant?,
    val cancelledAt: Instant?,
    val cancelReason: String?,
    val createdAt: Instant,
)

@JsonInclude(JsonInclude.Include.NON_NULL)
data class InventoryErrorResponse(
    val code: String,
    val message: String,
    val params: Map<String, Any>? = null,
)
