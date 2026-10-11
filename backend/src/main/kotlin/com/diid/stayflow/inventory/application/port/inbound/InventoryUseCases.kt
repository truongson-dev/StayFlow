package com.diid.stayflow.inventory.application.port.inbound

import com.diid.stayflow.inventory.application.command.CancelServiceOrderCommand
import com.diid.stayflow.inventory.application.command.ChangeServiceOrderStatusCommand
import com.diid.stayflow.inventory.application.command.CreateDocumentCommand
import com.diid.stayflow.inventory.application.command.CreateInternalItemCommand
import com.diid.stayflow.inventory.application.command.CreateItemCommand
import com.diid.stayflow.inventory.application.command.CreateServiceOrderCommand
import com.diid.stayflow.inventory.application.command.CreateSupplierCommand
import com.diid.stayflow.inventory.application.command.PlaceGuestOrderCommand
import com.diid.stayflow.inventory.application.command.PostDocumentCommand
import com.diid.stayflow.inventory.application.command.ReceiveGuestCashCommand
import com.diid.stayflow.inventory.application.command.UpdateDocumentCommand
import com.diid.stayflow.inventory.application.command.UpdateInternalItemCommand
import com.diid.stayflow.inventory.application.command.UpdateItemCommand
import com.diid.stayflow.inventory.application.command.UpdateServiceOrderCommand
import com.diid.stayflow.inventory.application.command.UpdateSupplierCommand
import com.diid.stayflow.inventory.application.command.VoidDocumentCommand
import com.diid.stayflow.inventory.application.query.GuestItemsQuery
import com.diid.stayflow.inventory.application.query.GuestOrdersQuery
import com.diid.stayflow.inventory.application.query.InventoryRecordQuery
import com.diid.stayflow.inventory.application.query.ListDocumentsQuery
import com.diid.stayflow.inventory.application.query.ListInternalItemsQuery
import com.diid.stayflow.inventory.application.query.ListItemsQuery
import com.diid.stayflow.inventory.application.query.ListMovementsQuery
import com.diid.stayflow.inventory.application.query.ListServiceOrdersQuery
import com.diid.stayflow.inventory.application.query.ListSuppliersQuery
import com.diid.stayflow.inventory.application.query.OpenBookingOrdersQuery
import com.diid.stayflow.inventory.application.query.PendingGuestCashQuery
import com.diid.stayflow.inventory.application.result.CatalogItemResult
import com.diid.stayflow.inventory.application.result.GuestItemResult
import com.diid.stayflow.inventory.application.result.GuestOrderResult
import com.diid.stayflow.inventory.application.result.InternalItemResult
import com.diid.stayflow.inventory.application.result.InventoryDocumentResult
import com.diid.stayflow.inventory.application.result.InventoryPageResult
import com.diid.stayflow.inventory.application.result.OpenBookingOrderResult
import com.diid.stayflow.inventory.application.result.PendingGuestCashResult
import com.diid.stayflow.inventory.application.result.ServiceOrderResult
import com.diid.stayflow.inventory.application.result.StockMovementResult
import com.diid.stayflow.inventory.application.result.SupplierResult

// Actor-facing use cases: each resolves the current identity and authorizes it for the accommodation.

fun interface ListSuppliersUseCase {
    fun execute(query: ListSuppliersQuery): InventoryPageResult<SupplierResult>
}

fun interface ReadSupplierUseCase {
    fun execute(query: InventoryRecordQuery): SupplierResult
}

fun interface CreateSupplierUseCase {
    fun execute(command: CreateSupplierCommand): SupplierResult
}

fun interface UpdateSupplierUseCase {
    fun execute(command: UpdateSupplierCommand): SupplierResult
}

fun interface ListItemsUseCase {
    fun execute(query: ListItemsQuery): InventoryPageResult<CatalogItemResult>
}

fun interface ReadItemUseCase {
    fun execute(query: InventoryRecordQuery): CatalogItemResult
}

fun interface CreateItemUseCase {
    fun execute(command: CreateItemCommand): CatalogItemResult
}

fun interface UpdateItemUseCase {
    fun execute(command: UpdateItemCommand): CatalogItemResult
}

fun interface ListInternalItemsUseCase {
    fun execute(query: ListInternalItemsQuery): InventoryPageResult<InternalItemResult>
}

fun interface ReadInternalItemUseCase {
    fun execute(query: InventoryRecordQuery): InternalItemResult
}

fun interface CreateInternalItemUseCase {
    fun execute(command: CreateInternalItemCommand): InternalItemResult
}

fun interface UpdateInternalItemUseCase {
    fun execute(command: UpdateInternalItemCommand): InternalItemResult
}

fun interface ListDocumentsUseCase {
    fun execute(query: ListDocumentsQuery): InventoryPageResult<InventoryDocumentResult>
}

fun interface ReadDocumentUseCase {
    fun execute(query: InventoryRecordQuery): InventoryDocumentResult
}

fun interface CreateDocumentUseCase {
    fun execute(command: CreateDocumentCommand): InventoryDocumentResult
}

fun interface UpdateDocumentUseCase {
    fun execute(command: UpdateDocumentCommand): InventoryDocumentResult
}

/** Applies every line to stock under item row locks; a receipt paid on the spot writes its cash line, one paid later opens its payable. */
fun interface PostDocumentUseCase {
    fun execute(command: PostDocumentCommand): InventoryDocumentResult
}

/** Voids a draft, or reverses a posted document, its cash line and its unsettled payable (D7). */
fun interface VoidDocumentUseCase {
    fun execute(command: VoidDocumentCommand): InventoryDocumentResult
}

fun interface ListMovementsUseCase {
    fun execute(query: ListMovementsQuery): InventoryPageResult<StockMovementResult>
}

fun interface ListServiceOrdersUseCase {
    fun execute(query: ListServiceOrdersQuery): InventoryPageResult<ServiceOrderResult>
}

fun interface ReadServiceOrderUseCase {
    fun execute(query: InventoryRecordQuery): ServiceOrderResult
}

fun interface CreateServiceOrderUseCase {
    fun execute(command: CreateServiceOrderCommand): ServiceOrderResult
}

fun interface UpdateServiceOrderUseCase {
    fun execute(command: UpdateServiceOrderCommand): ServiceOrderResult
}

/** Moves an order forward; reaching SERVED takes stock and charges the folio or records the walk-in payment. */
fun interface ChangeServiceOrderStatusUseCase {
    fun execute(command: ChangeServiceOrderStatusCommand): ServiceOrderResult
}

/** Cancels an order; a served one returns its stock and zeroes its folio line or reverses its cash line. */
fun interface CancelServiceOrderUseCase {
    fun execute(command: CancelServiceOrderCommand): ServiceOrderResult
}

/** The current guest's catalog: active FRONT items at VAT-inclusive prices. */
fun interface ListGuestItemsUseCase {
    fun execute(query: GuestItemsQuery): InventoryPageResult<GuestItemResult>
}

/** The current guest orders for their checked-in stay; the order holds its goods and opens its delivery task. */
fun interface PlaceGuestOrderUseCase {
    fun execute(command: PlaceGuestOrderCommand): GuestOrderResult
}

/** Guest order cash housekeepers still hold for reception, oldest first. */
fun interface ListPendingGuestCashUseCase {
    fun execute(query: PendingGuestCashQuery): List<PendingGuestCashResult>
}

/**
 * Reception received the cash a housekeeper collected for a guest order: one folio `CASH` payment in the open cash
 * shift, idempotent per order.
 */
fun interface ReceiveGuestCashUseCase {
    fun execute(command: ReceiveGuestCashCommand): ServiceOrderResult
}

/**
 * System read for booking checkout: the guest order cash of booking [PendingGuestCashQuery.bookingId] that
 * housekeepers still hold. No actor, joins the caller's transaction.
 */
fun interface ReadPendingGuestCashUseCase {
    fun execute(query: PendingGuestCashQuery): List<PendingGuestCashResult>
}

/**
 * System read for booking checkout: the orders of booking [OpenBookingOrdersQuery.bookingId] neither served nor
 * cancelled, which would charge its folio once served. No actor, joins the caller's transaction.
 */
fun interface ReadOpenBookingOrdersUseCase {
    fun execute(query: OpenBookingOrdersQuery): List<OpenBookingOrderResult>
}

fun interface ListGuestOrdersUseCase {
    fun execute(query: GuestOrdersQuery): InventoryPageResult<GuestOrderResult>
}
