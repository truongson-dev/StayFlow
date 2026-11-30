package com.diid.stayflow.inventory.adapter.inbound.web

import com.diid.stayflow.inventory.adapter.inbound.web.mapper.response
import com.diid.stayflow.inventory.adapter.inbound.web.request.CreateSupplierRequest
import com.diid.stayflow.inventory.adapter.inbound.web.request.UpdateSupplierRequest
import com.diid.stayflow.inventory.application.command.CreateSupplierCommand
import com.diid.stayflow.inventory.application.command.UpdateSupplierCommand
import com.diid.stayflow.inventory.application.port.inbound.CreateSupplierUseCase
import com.diid.stayflow.inventory.application.port.inbound.ListSuppliersUseCase
import com.diid.stayflow.inventory.application.port.inbound.ReadSupplierUseCase
import com.diid.stayflow.inventory.application.port.inbound.UpdateSupplierUseCase
import com.diid.stayflow.inventory.application.query.InventoryRecordQuery
import com.diid.stayflow.inventory.application.query.ListSuppliersQuery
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
@RequestMapping("/api/inventory/accommodations/{accommodationId}/suppliers")
class InventorySupplierController(
    private val list: ListSuppliersUseCase,
    private val read: ReadSupplierUseCase,
    private val create: CreateSupplierUseCase,
    private val update: UpdateSupplierUseCase,
) {
    @GetMapping
    fun list(
        @PathVariable accommodationId: String,
        @RequestParam(required = false) q: String?,
        @RequestParam(required = false) active: Boolean?,
        @RequestParam(defaultValue = "0") page: Int,
        @RequestParam(defaultValue = "20") size: Int,
    ) = list.execute(ListSuppliersQuery(accommodationId, q, active, page, size)).response { it.response() }

    @GetMapping("/{id}")
    fun read(
        @PathVariable accommodationId: String,
        @PathVariable id: String,
    ) = read.execute(InventoryRecordQuery(accommodationId, id)).response()

    @PostMapping
    @ResponseStatus(HttpStatus.CREATED)
    fun create(
        @PathVariable accommodationId: String,
        @RequestBody request: CreateSupplierRequest,
    ) = create
        .execute(
            CreateSupplierCommand(
                accommodationId,
                request.name,
                request.phone,
                request.email,
                request.taxCode,
                request.address,
                request.note,
            ),
        ).response()

    /** Absent fields keep the stored value; `isActive = false` deactivates the supplier. */
    @PatchMapping("/{id}")
    fun update(
        @PathVariable accommodationId: String,
        @PathVariable id: String,
        @RequestBody request: UpdateSupplierRequest,
    ) = update
        .execute(
            UpdateSupplierCommand(
                accommodationId,
                id,
                request.name,
                request.phone,
                request.email,
                request.taxCode,
                request.address,
                request.note,
                request.isActive,
            ),
        ).response()
}
