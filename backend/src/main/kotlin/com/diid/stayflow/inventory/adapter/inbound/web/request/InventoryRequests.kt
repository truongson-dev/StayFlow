package com.diid.stayflow.inventory.adapter.inbound.web.request

import com.diid.stayflow.inventory.application.command.DocumentLineCommand
import com.diid.stayflow.inventory.application.command.DocumentPaymentCommand
import com.diid.stayflow.inventory.application.command.FieldUpdate
import com.diid.stayflow.inventory.application.command.OrderItemCommand
import com.diid.stayflow.inventory.application.command.OrderStockDispositionCommand
import com.fasterxml.jackson.databind.annotation.JsonDeserialize
import java.time.LocalDate

@JsonDeserialize(using = CreateSupplierRequestDeserializer::class)
data class CreateSupplierRequest(
    val name: String?,
    val phone: String?,
    val email: String?,
    val taxCode: String?,
    val address: String?,
    val note: String?,
)

/** Optional contact fields: absent keeps, `null` clears; `isActive = false` is the supplier delete. */
@JsonDeserialize(using = UpdateSupplierRequestDeserializer::class)
data class UpdateSupplierRequest(
    val name: String?,
    val phone: FieldUpdate<String?>?,
    val email: FieldUpdate<String?>?,
    val taxCode: FieldUpdate<String?>?,
    val address: FieldUpdate<String?>?,
    val note: FieldUpdate<String?>?,
    val isActive: Boolean?,
)

@JsonDeserialize(using = CreateItemRequestDeserializer::class)
data class CreateItemRequest(
    val name: String?,
    val type: String,
    val group: String,
    val unit: String?,
    val price: Long,
    val hasVat: Boolean?,
    val lowThreshold: Int?,
)

@JsonDeserialize(using = UpdateItemRequestDeserializer::class)
data class UpdateItemRequest(
    val name: String?,
    val group: String?,
    val unit: String?,
    val price: Long?,
    val hasVat: Boolean?,
    val lowThreshold: Int?,
    val isActive: Boolean?,
)

@JsonDeserialize(using = CreateInternalItemRequestDeserializer::class)
data class CreateInternalItemRequest(
    val name: String?,
    val group: String,
    val unit: String?,
    val lowThreshold: Int?,
)

@JsonDeserialize(using = UpdateInternalItemRequestDeserializer::class)
data class UpdateInternalItemRequest(
    val name: String?,
    val group: String?,
    val unit: String?,
    val lowThreshold: Int?,
    val isActive: Boolean?,
)

/** `store` defaults to FRONT. */
@JsonDeserialize(using = CreateDocumentRequestDeserializer::class)
data class CreateDocumentRequest(
    val type: String,
    val store: String?,
    val supplierId: String?,
    val documentDate: LocalDate?,
    val payment: DocumentPaymentCommand?,
    val note: String?,
    val lines: List<DocumentLineCommand>,
)

/** Drafts only: `supplierId` / `payment` / `note` absent keeps, `null` clears; `lines` replaces every line. */
@JsonDeserialize(using = UpdateDocumentRequestDeserializer::class)
data class UpdateDocumentRequest(
    val supplierId: FieldUpdate<String?>?,
    val documentDate: LocalDate?,
    val payment: FieldUpdate<DocumentPaymentCommand?>?,
    val note: FieldUpdate<String?>?,
    val lines: List<DocumentLineCommand>?,
    val recounted: Boolean? = null,
)

@JsonDeserialize(using = ReasonRequestDeserializer::class)
data class ReasonRequest(
    val reason: String?,
)

@JsonDeserialize(using = CreateServiceOrderRequestDeserializer::class)
data class CreateServiceOrderRequest(
    val type: String,
    val bookingId: String?,
    val customerName: String?,
    val note: String?,
    val serveNow: Boolean?,
    val paymentMethod: String?,
    val items: List<OrderItemCommand>,
    val reservationId: String? = null,
)

@JsonDeserialize(using = PreviewServiceOrderRequestDeserializer::class)
data class PreviewServiceOrderRequest(
    val items: List<OrderItemCommand>,
)

@JsonDeserialize(using = PreviewGuestOrderRequestDeserializer::class)
data class PreviewGuestOrderRequest(
    val items: List<OrderItemCommand>,
)

/** `settlement` is `CASH` or `ROOM`; `caseId` names the guest's analytic case of the guest service process. */
@JsonDeserialize(using = PlaceGuestOrderRequestDeserializer::class)
data class PlaceGuestOrderRequest(
    val settlement: String,
    val note: String?,
    val items: List<OrderItemCommand>,
    val caseId: String?,
    val expectedTotal: Long? = null,
)

@JsonDeserialize(using = UpdateServiceOrderRequestDeserializer::class)
data class UpdateServiceOrderRequest(
    val version: Long,
    val note: FieldUpdate<String?>?,
    val items: List<OrderItemCommand>?,
    val stockDisposition: OrderStockDispositionCommand?,
)

@JsonDeserialize(using = CancelServiceOrderRequestDeserializer::class)
data class CancelServiceOrderRequest(
    val reason: String?,
    val stockDisposition: OrderStockDispositionCommand?,
)

@JsonDeserialize(using = ChangeServiceOrderStatusRequestDeserializer::class)
data class ChangeServiceOrderStatusRequest(
    val status: String,
    val paymentMethod: String?,
)
