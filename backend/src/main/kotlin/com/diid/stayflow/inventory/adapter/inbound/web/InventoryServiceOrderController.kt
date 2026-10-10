package com.diid.stayflow.inventory.adapter.inbound.web

import com.diid.stayflow.inventory.adapter.inbound.web.mapper.response
import com.diid.stayflow.inventory.adapter.inbound.web.request.CancelServiceOrderRequest
import com.diid.stayflow.inventory.adapter.inbound.web.request.ChangeServiceOrderStatusRequest
import com.diid.stayflow.inventory.adapter.inbound.web.request.CreateServiceOrderRequest
import com.diid.stayflow.inventory.adapter.inbound.web.request.PreviewServiceOrderRequest
import com.diid.stayflow.inventory.adapter.inbound.web.request.UpdateServiceOrderRequest
import com.diid.stayflow.inventory.application.command.CancelServiceOrderCommand
import com.diid.stayflow.inventory.application.command.ChangeServiceOrderStatusCommand
import com.diid.stayflow.inventory.application.command.CreateServiceOrderCommand
import com.diid.stayflow.inventory.application.command.PreviewServiceOrderCommand
import com.diid.stayflow.inventory.application.command.ReceiveGuestCashCommand
import com.diid.stayflow.inventory.application.command.UpdateServiceOrderCommand
import com.diid.stayflow.inventory.application.port.inbound.CancelServiceOrderUseCase
import com.diid.stayflow.inventory.application.port.inbound.ChangeServiceOrderStatusUseCase
import com.diid.stayflow.inventory.application.port.inbound.CreateServiceOrderUseCase
import com.diid.stayflow.inventory.application.port.inbound.ListPendingGuestCashUseCase
import com.diid.stayflow.inventory.application.port.inbound.ListServiceOrdersUseCase
import com.diid.stayflow.inventory.application.port.inbound.PreviewServiceOrderUseCase
import com.diid.stayflow.inventory.application.port.inbound.ReadOrderStockAdjustmentsUseCase
import com.diid.stayflow.inventory.application.port.inbound.ReadServiceOrderUseCase
import com.diid.stayflow.inventory.application.port.inbound.ReceiveGuestCashUseCase
import com.diid.stayflow.inventory.application.port.inbound.UpdateServiceOrderUseCase
import com.diid.stayflow.inventory.application.query.InventoryRecordQuery
import com.diid.stayflow.inventory.application.query.ListServiceOrdersQuery
import com.diid.stayflow.inventory.application.query.PendingGuestCashQuery
import org.springframework.http.HttpStatus
import org.springframework.web.bind.annotation.GetMapping
import org.springframework.web.bind.annotation.PatchMapping
import org.springframework.web.bind.annotation.PathVariable
import org.springframework.web.bind.annotation.PostMapping
import org.springframework.web.bind.annotation.RequestBody
import org.springframework.web.bind.annotation.RequestHeader
import org.springframework.web.bind.annotation.RequestMapping
import org.springframework.web.bind.annotation.RequestParam
import org.springframework.web.bind.annotation.ResponseStatus
import org.springframework.web.bind.annotation.RestController

@RestController
@RequestMapping("/api/inventory/accommodations/{accommodationId}/service-orders")
class InventoryServiceOrderController(
    private val list: ListServiceOrdersUseCase,
    private val read: ReadServiceOrderUseCase,
    private val create: CreateServiceOrderUseCase,
    private val update: UpdateServiceOrderUseCase,
    private val status: ChangeServiceOrderStatusUseCase,
    private val cancel: CancelServiceOrderUseCase,
    private val pendingCash: ListPendingGuestCashUseCase,
    private val receiveCash: ReceiveGuestCashUseCase,
    private val adjustments: ReadOrderStockAdjustmentsUseCase,
    private val preview: PreviewServiceOrderUseCase,
) {
    @GetMapping
    fun list(
        @PathVariable accommodationId: String,
        @RequestParam(required = false) status: String?,
        @RequestParam(required = false) bookingId: String?,
        @RequestParam(defaultValue = "0") page: Int,
        @RequestParam(defaultValue = "20") size: Int,
        @RequestParam(required = false) reservationId: String?,
    ) = list.execute(ListServiceOrdersQuery(accommodationId, status, bookingId, page, size, reservationId)).response { it.response() }

    /** Guest order cash housekeepers still hold for reception, oldest first; optionally limited to a booking or stay. */
    @GetMapping("/guest-cash")
    fun pendingCash(
        @PathVariable accommodationId: String,
        @RequestParam(required = false) bookingId: String?,
        @RequestParam(required = false) reservationId: String?,
    ) = pendingCash.execute(PendingGuestCashQuery(accommodationId, bookingId, reservationId)).map { it.response() }

    @GetMapping("/{id}")
    fun read(
        @PathVariable accommodationId: String,
        @PathVariable id: String,
    ) = read.execute(InventoryRecordQuery(accommodationId, id)).response()

    @GetMapping("/{id}/stock-adjustments")
    fun stockAdjustments(
        @PathVariable accommodationId: String,
        @PathVariable id: String,
    ) = adjustments.execute(InventoryRecordQuery(accommodationId, id)).map { it.response() }

    /** What a desk sale of these items collects now, VAT added; nothing is stored. */
    @PostMapping("/preview")
    fun preview(
        @PathVariable accommodationId: String,
        @RequestBody request: PreviewServiceOrderRequest,
    ) = preview.execute(PreviewServiceOrderCommand(accommodationId, request.items)).response()

    /**
     * `serveNow = true` serves at once: stock, then the folio line (booking) or the cash line (walk-in). An order
     * served at once needs `Idempotency-Key`; a retry with the same key and body returns the stored order.
     */
    @PostMapping
    @ResponseStatus(HttpStatus.CREATED)
    fun create(
        @PathVariable accommodationId: String,
        @RequestHeader("Idempotency-Key", required = false) idempotencyKey: String?,
        @RequestBody request: CreateServiceOrderRequest,
    ) = create
        .execute(
            CreateServiceOrderCommand(
                accommodationId,
                request.type,
                request.bookingId,
                request.customerName,
                request.note,
                request.serveNow,
                request.paymentMethod,
                request.items,
                idempotencyKey,
                request.reservationId,
            ),
        ).response()

    /** `version` must match; a served booking order moves its stock and folio line with the new items. */
    @PatchMapping("/{id}")
    fun update(
        @PathVariable accommodationId: String,
        @PathVariable id: String,
        @RequestBody request: UpdateServiceOrderRequest,
    ) = update
        .execute(
            UpdateServiceOrderCommand(accommodationId, id, request.version, request.note, request.items, request.stockDisposition),
        ).response()

    /** Serving a walk-in order takes its payment and needs `Idempotency-Key`; a retry returns the stored order. */
    @PostMapping("/{id}/status")
    fun status(
        @PathVariable accommodationId: String,
        @PathVariable id: String,
        @RequestHeader("Idempotency-Key", required = false) idempotencyKey: String?,
        @RequestBody request: ChangeServiceOrderStatusRequest,
    ) = status
        .execute(ChangeServiceOrderStatusCommand(accommodationId, id, request.status, request.paymentMethod, idempotencyKey))
        .response()

    /** Reception received a guest order's cash from its housekeeper: one folio `CASH` payment in the open cash shift. */
    @PostMapping("/{id}/cash-received")
    fun receiveCash(
        @PathVariable accommodationId: String,
        @PathVariable id: String,
    ) = receiveCash.execute(ReceiveGuestCashCommand(accommodationId, id)).response()

    @PostMapping("/{id}/cancel")
    fun cancel(
        @PathVariable accommodationId: String,
        @PathVariable id: String,
        @RequestBody request: CancelServiceOrderRequest,
    ) = cancel.execute(CancelServiceOrderCommand(accommodationId, id, request.reason, request.stockDisposition)).response()
}
