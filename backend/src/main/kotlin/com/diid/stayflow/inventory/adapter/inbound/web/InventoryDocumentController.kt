package com.diid.stayflow.inventory.adapter.inbound.web

import com.diid.stayflow.inventory.adapter.inbound.web.mapper.response
import com.diid.stayflow.inventory.adapter.inbound.web.request.CreateDocumentRequest
import com.diid.stayflow.inventory.adapter.inbound.web.request.ReasonRequest
import com.diid.stayflow.inventory.adapter.inbound.web.request.UpdateDocumentRequest
import com.diid.stayflow.inventory.application.command.CreateDocumentCommand
import com.diid.stayflow.inventory.application.command.PostDocumentCommand
import com.diid.stayflow.inventory.application.command.UpdateDocumentCommand
import com.diid.stayflow.inventory.application.command.VoidDocumentCommand
import com.diid.stayflow.inventory.application.port.inbound.CreateDocumentUseCase
import com.diid.stayflow.inventory.application.port.inbound.ListDocumentsUseCase
import com.diid.stayflow.inventory.application.port.inbound.ListMovementsUseCase
import com.diid.stayflow.inventory.application.port.inbound.PostDocumentUseCase
import com.diid.stayflow.inventory.application.port.inbound.ReadDocumentUseCase
import com.diid.stayflow.inventory.application.port.inbound.UpdateDocumentUseCase
import com.diid.stayflow.inventory.application.port.inbound.VoidDocumentUseCase
import com.diid.stayflow.inventory.application.query.InventoryRecordQuery
import com.diid.stayflow.inventory.application.query.ListDocumentsQuery
import com.diid.stayflow.inventory.application.query.ListMovementsQuery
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
@RequestMapping("/api/inventory/accommodations/{accommodationId}")
class InventoryDocumentController(
    private val list: ListDocumentsUseCase,
    private val read: ReadDocumentUseCase,
    private val create: CreateDocumentUseCase,
    private val update: UpdateDocumentUseCase,
    private val post: PostDocumentUseCase,
    private val void: VoidDocumentUseCase,
    private val movements: ListMovementsUseCase,
) {
    @GetMapping("/documents")
    fun list(
        @PathVariable accommodationId: String,
        @RequestParam(required = false) type: String?,
        @RequestParam(required = false) store: String?,
        @RequestParam(required = false) status: String?,
        @RequestParam(defaultValue = "0") page: Int,
        @RequestParam(defaultValue = "20") size: Int,
    ) = list.execute(ListDocumentsQuery(accommodationId, type, store, status, page, size)).response { it.response() }

    @GetMapping("/documents/{id}")
    fun read(
        @PathVariable accommodationId: String,
        @PathVariable id: String,
    ) = read.execute(InventoryRecordQuery(accommodationId, id)).response()

    @PostMapping("/documents")
    @ResponseStatus(HttpStatus.CREATED)
    fun create(
        @PathVariable accommodationId: String,
        @RequestBody request: CreateDocumentRequest,
    ) = create
        .execute(
            CreateDocumentCommand(
                accommodationId,
                request.type,
                request.store,
                request.supplierId,
                request.documentDate,
                request.payment,
                request.note,
                request.lines,
            ),
        ).response()

    /** Drafts only; absent fields keep the stored value and `lines` replaces every line. */
    @PatchMapping("/documents/{id}")
    fun update(
        @PathVariable accommodationId: String,
        @PathVariable id: String,
        @RequestBody request: UpdateDocumentRequest,
    ) = update
        .execute(
            UpdateDocumentCommand(
                accommodationId,
                id,
                request.supplierId,
                request.documentDate,
                request.payment,
                request.note,
                request.lines,
                request.recounted,
            ),
        ).response()

    @PostMapping("/documents/{id}/post")
    fun post(
        @PathVariable accommodationId: String,
        @PathVariable id: String,
    ) = post.execute(PostDocumentCommand(accommodationId, id)).response()

    @PostMapping("/documents/{id}/void")
    fun void(
        @PathVariable accommodationId: String,
        @PathVariable id: String,
        @RequestBody request: ReasonRequest,
    ) = void.execute(VoidDocumentCommand(accommodationId, id, request.reason)).response()

    @GetMapping("/movements")
    fun movements(
        @PathVariable accommodationId: String,
        @RequestParam(required = false) store: String?,
        @RequestParam(required = false) itemId: String?,
        @RequestParam(required = false) documentId: String?,
        @RequestParam(defaultValue = "0") page: Int,
        @RequestParam(defaultValue = "20") size: Int,
    ) = movements.execute(ListMovementsQuery(accommodationId, store, itemId, documentId, page, size)).response { it.response() }
}
