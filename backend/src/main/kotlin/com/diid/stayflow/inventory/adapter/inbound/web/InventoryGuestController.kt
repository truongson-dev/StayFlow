package com.diid.stayflow.inventory.adapter.inbound.web

import com.diid.stayflow.inventory.adapter.inbound.web.mapper.response
import com.diid.stayflow.inventory.adapter.inbound.web.request.PlaceGuestOrderRequest
import com.diid.stayflow.inventory.adapter.inbound.web.request.PreviewGuestOrderRequest
import com.diid.stayflow.inventory.application.command.PlaceGuestOrderCommand
import com.diid.stayflow.inventory.application.command.PreviewGuestOrderCommand
import com.diid.stayflow.inventory.application.port.inbound.ListGuestItemsUseCase
import com.diid.stayflow.inventory.application.port.inbound.ListGuestOrdersUseCase
import com.diid.stayflow.inventory.application.port.inbound.PlaceGuestOrderUseCase
import com.diid.stayflow.inventory.application.port.inbound.PreviewGuestOrderUseCase
import com.diid.stayflow.inventory.application.query.GuestItemsQuery
import com.diid.stayflow.inventory.application.query.GuestOrdersQuery
import org.springframework.http.HttpStatus
import org.springframework.web.bind.annotation.GetMapping
import org.springframework.web.bind.annotation.PathVariable
import org.springframework.web.bind.annotation.PostMapping
import org.springframework.web.bind.annotation.RequestBody
import org.springframework.web.bind.annotation.RequestHeader
import org.springframework.web.bind.annotation.RequestMapping
import org.springframework.web.bind.annotation.RequestParam
import org.springframework.web.bind.annotation.ResponseStatus
import org.springframework.web.bind.annotation.RestController

/** The PWA minimart, only for the guest access token of a stay in the accommodation. */
@RestController
@RequestMapping("/api/inventory/accommodations/{accommodationId}/guest")
class InventoryGuestController(
    private val items: ListGuestItemsUseCase,
    private val orders: ListGuestOrdersUseCase,
    private val place: PlaceGuestOrderUseCase,
    private val preview: PreviewGuestOrderUseCase,
) {
    @GetMapping("/items")
    fun items(
        @PathVariable accommodationId: String,
        @RequestParam(required = false) q: String?,
        @RequestParam(required = false) group: String?,
        @RequestParam(defaultValue = "0") page: Int,
        @RequestParam(defaultValue = "50") size: Int,
    ) = items.execute(GuestItemsQuery(accommodationId, q, group, page, size)).response { it.response() }

    @GetMapping("/orders")
    fun orders(
        @PathVariable accommodationId: String,
        @RequestParam(defaultValue = "0") page: Int,
        @RequestParam(defaultValue = "20") size: Int,
    ) = orders.execute(GuestOrdersQuery(accommodationId, page, size)).response { it.response() }

    @PostMapping("/orders/preview")
    fun preview(
        @PathVariable accommodationId: String,
        @RequestBody request: PreviewGuestOrderRequest,
    ) = preview.execute(PreviewGuestOrderCommand(accommodationId, request.items)).response()

    /** Needs `Idempotency-Key`; a retry with the same key and body returns the order already placed. */
    @PostMapping("/orders")
    @ResponseStatus(HttpStatus.CREATED)
    fun place(
        @PathVariable accommodationId: String,
        @RequestHeader("Idempotency-Key", required = false) idempotencyKey: String?,
        @RequestBody request: PlaceGuestOrderRequest,
    ) = place
        .execute(
            PlaceGuestOrderCommand(
                accommodationId,
                request.settlement,
                request.note,
                request.items,
                idempotencyKey,
                request.caseId,
                request.expectedTotal,
            ),
        ).response()
}
