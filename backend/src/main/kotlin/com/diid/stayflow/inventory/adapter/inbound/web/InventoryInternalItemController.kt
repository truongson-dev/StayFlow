package com.diid.stayflow.inventory.adapter.inbound.web

import com.diid.stayflow.inventory.adapter.inbound.web.mapper.response
import com.diid.stayflow.inventory.adapter.inbound.web.request.CreateInternalItemRequest
import com.diid.stayflow.inventory.adapter.inbound.web.request.UpdateInternalItemRequest
import com.diid.stayflow.inventory.application.command.CreateInternalItemCommand
import com.diid.stayflow.inventory.application.command.UpdateInternalItemCommand
import com.diid.stayflow.inventory.application.port.inbound.CreateInternalItemUseCase
import com.diid.stayflow.inventory.application.port.inbound.ListInternalItemsUseCase
import com.diid.stayflow.inventory.application.port.inbound.ReadInternalItemUseCase
import com.diid.stayflow.inventory.application.port.inbound.UpdateInternalItemUseCase
import com.diid.stayflow.inventory.application.query.InventoryRecordQuery
import com.diid.stayflow.inventory.application.query.ListInternalItemsQuery
import org.springframework.http.HttpStatus
import org.springframework.web.bind.annotation.GetMapping
import org.springframework.web.bind.annotation.PatchMapping
import org.springframework.web.bind.annotation.PathVariable
import org.springframework.web.bind.annotation.PostMapping
import org.springframework.web.bind.annotation.RequestBody
import org.springframework.web.bind.annotation.RequestMapping
import org.springframework.web.bind.annotation.RequestParam
import org.springframework.web.bind.annotation.ResponseStatus
import org.springframework.web.bind.annotation.RestController

/** Consumables of the INTERNAL store; their stock moves only through INTERNAL documents. */
@RestController
@RequestMapping("/api/inventory/accommodations/{accommodationId}/internal-items")
class InventoryInternalItemController(
    private val list: ListInternalItemsUseCase,
    private val read: ReadInternalItemUseCase,
    private val create: CreateInternalItemUseCase,
    private val update: UpdateInternalItemUseCase,
) {
    @GetMapping
    fun list(
        @PathVariable accommodationId: String,
        @RequestParam(required = false) q: String?,
        @RequestParam(required = false) group: String?,
        @RequestParam(required = false) low: Boolean?,
        @RequestParam(defaultValue = "0") page: Int,
        @RequestParam(defaultValue = "20") size: Int,
    ) = list.execute(ListInternalItemsQuery(accommodationId, q, group, low, page, size)).response { it.response() }

    @GetMapping("/{id}")
    fun read(
        @PathVariable accommodationId: String,
        @PathVariable id: String,
    ) = read.execute(InventoryRecordQuery(accommodationId, id)).response()

    @PostMapping
    @ResponseStatus(HttpStatus.CREATED)
    fun create(
        @PathVariable accommodationId: String,
        @RequestBody request: CreateInternalItemRequest,
    ) = create
        .execute(CreateInternalItemCommand(accommodationId, request.name, request.group, request.unit, request.lowThreshold))
        .response()

    /** `stock` is not editable. */
    @PatchMapping("/{id}")
    fun update(
        @PathVariable accommodationId: String,
        @PathVariable id: String,
        @RequestBody request: UpdateInternalItemRequest,
    ) = update
        .execute(
            UpdateInternalItemCommand(
                accommodationId,
                id,
                request.name,
                request.group,
                request.unit,
                request.lowThreshold,
                request.isActive,
            ),
        ).response()
}
