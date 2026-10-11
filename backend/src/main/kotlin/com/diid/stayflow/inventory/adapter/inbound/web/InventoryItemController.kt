package com.diid.stayflow.inventory.adapter.inbound.web

import com.diid.stayflow.inventory.adapter.inbound.web.mapper.response
import com.diid.stayflow.inventory.adapter.inbound.web.request.CreateItemRequest
import com.diid.stayflow.inventory.adapter.inbound.web.request.UpdateItemRequest
import com.diid.stayflow.inventory.application.command.CreateItemCommand
import com.diid.stayflow.inventory.application.command.UpdateItemCommand
import com.diid.stayflow.inventory.application.port.inbound.CreateItemUseCase
import com.diid.stayflow.inventory.application.port.inbound.ListItemsUseCase
import com.diid.stayflow.inventory.application.port.inbound.ReadItemUseCase
import com.diid.stayflow.inventory.application.port.inbound.UpdateItemUseCase
import com.diid.stayflow.inventory.application.query.InventoryRecordQuery
import com.diid.stayflow.inventory.application.query.ListItemsQuery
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

@RestController
@RequestMapping("/api/inventory/accommodations/{accommodationId}/items")
class InventoryItemController(
    private val list: ListItemsUseCase,
    private val read: ReadItemUseCase,
    private val create: CreateItemUseCase,
    private val update: UpdateItemUseCase,
) {
    @GetMapping
    fun list(
        @PathVariable accommodationId: String,
        @RequestParam(required = false) q: String?,
        @RequestParam(required = false) type: String?,
        @RequestParam(required = false) group: String?,
        @RequestParam(required = false) low: Boolean?,
        @RequestParam(defaultValue = "0") page: Int,
        @RequestParam(defaultValue = "20") size: Int,
    ) = list.execute(ListItemsQuery(accommodationId, q, type, group, low, page, size)).response { it.response() }

    @GetMapping("/{id}")
    fun read(
        @PathVariable accommodationId: String,
        @PathVariable id: String,
    ) = read.execute(InventoryRecordQuery(accommodationId, id)).response()

    @PostMapping
    @ResponseStatus(HttpStatus.CREATED)
    fun create(
        @PathVariable accommodationId: String,
        @RequestBody request: CreateItemRequest,
    ) = create
        .execute(
            CreateItemCommand(
                accommodationId,
                request.name,
                request.type,
                request.group,
                request.unit,
                request.price,
                request.hasVat,
                request.lowThreshold,
            ),
        ).response()

    /** `type` and `stock` are not editable; stock moves only through documents and served orders. */
    @PatchMapping("/{id}")
    fun update(
        @PathVariable accommodationId: String,
        @PathVariable id: String,
        @RequestBody request: UpdateItemRequest,
    ) = update
        .execute(
            UpdateItemCommand(
                accommodationId,
                id,
                request.name,
                request.group,
                request.unit,
                request.price,
                request.hasVat,
                request.lowThreshold,
                request.isActive,
            ),
        ).response()
}
