package com.diid.stayflow.einvoice.adapter.inbound.web

import com.diid.stayflow.einvoice.adapter.inbound.web.mapper.command
import com.diid.stayflow.einvoice.adapter.inbound.web.mapper.response
import com.diid.stayflow.einvoice.adapter.inbound.web.request.CancelEinvoiceRequest
import com.diid.stayflow.einvoice.adapter.inbound.web.request.CreateEinvoiceRequest
import com.diid.stayflow.einvoice.adapter.inbound.web.request.ManualIssueRequest
import com.diid.stayflow.einvoice.adapter.inbound.web.request.UpdateEinvoiceRequest
import com.diid.stayflow.einvoice.application.command.CancelEinvoiceCommand
import com.diid.stayflow.einvoice.application.command.EinvoiceCommand
import com.diid.stayflow.einvoice.application.command.RecordManualIssueCommand
import com.diid.stayflow.einvoice.application.port.inbound.CancelEinvoiceUseCase
import com.diid.stayflow.einvoice.application.port.inbound.CreateEinvoiceUseCase
import com.diid.stayflow.einvoice.application.port.inbound.DeleteEinvoiceUseCase
import com.diid.stayflow.einvoice.application.port.inbound.ExportEinvoiceUseCase
import com.diid.stayflow.einvoice.application.port.inbound.IssueEinvoiceUseCase
import com.diid.stayflow.einvoice.application.port.inbound.ListEinvoicesUseCase
import com.diid.stayflow.einvoice.application.port.inbound.PreviewEinvoiceUseCase
import com.diid.stayflow.einvoice.application.port.inbound.ReadEinvoiceUseCase
import com.diid.stayflow.einvoice.application.port.inbound.ReconcileEinvoiceUseCase
import com.diid.stayflow.einvoice.application.port.inbound.RecordManualIssueUseCase
import com.diid.stayflow.einvoice.application.port.inbound.SummarizeEinvoicesUseCase
import com.diid.stayflow.einvoice.application.port.inbound.UpdateEinvoiceUseCase
import com.diid.stayflow.einvoice.application.query.AccommodationEinvoiceQuery
import com.diid.stayflow.einvoice.application.query.EinvoiceQuery
import com.diid.stayflow.einvoice.application.query.ListEinvoicesQuery
import org.springframework.http.ContentDisposition
import org.springframework.http.HttpHeaders
import org.springframework.http.HttpStatus
import org.springframework.http.MediaType
import org.springframework.http.ResponseEntity
import org.springframework.web.bind.annotation.DeleteMapping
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
@RequestMapping("/api/einvoice/accommodations/{accommodationId}/invoices")
class EinvoiceController(
    private val list: ListEinvoicesUseCase,
    private val summarize: SummarizeEinvoicesUseCase,
    private val read: ReadEinvoiceUseCase,
    private val create: CreateEinvoiceUseCase,
    private val update: UpdateEinvoiceUseCase,
    private val delete: DeleteEinvoiceUseCase,
    private val export: ExportEinvoiceUseCase,
    private val manualIssue: RecordManualIssueUseCase,
    private val preview: PreviewEinvoiceUseCase,
    private val issue: IssueEinvoiceUseCase,
    private val reconcile: ReconcileEinvoiceUseCase,
    private val cancel: CancelEinvoiceUseCase,
) {
    @GetMapping
    fun list(
        @PathVariable accommodationId: String,
        @RequestParam(required = false) status: String?,
        @RequestParam(defaultValue = "0") page: Int,
        @RequestParam(defaultValue = "20") size: Int,
    ) = list.execute(ListEinvoicesQuery(accommodationId, status, page, size)).response()

    @GetMapping("/summary")
    fun summary(
        @PathVariable accommodationId: String,
    ) = summarize.execute(AccommodationEinvoiceQuery(accommodationId)).response()

    @GetMapping("/{id}")
    fun read(
        @PathVariable accommodationId: String,
        @PathVariable id: String,
    ) = read.execute(EinvoiceQuery(accommodationId, id)).response()

    @PostMapping
    @ResponseStatus(HttpStatus.CREATED)
    fun create(
        @PathVariable accommodationId: String,
        @RequestBody request: CreateEinvoiceRequest,
    ) = create.execute(request.command(accommodationId)).response()

    @PatchMapping("/{id}")
    fun update(
        @PathVariable accommodationId: String,
        @PathVariable id: String,
        @RequestBody request: UpdateEinvoiceRequest,
    ) = update.execute(request.command(accommodationId, id)).response()

    @DeleteMapping("/{id}")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    fun delete(
        @PathVariable accommodationId: String,
        @PathVariable id: String,
    ) = delete.execute(EinvoiceCommand(accommodationId, id))

    /** The 18-column sheet for manual import; a DRAFT becomes EXPORTED. */
    @GetMapping("/{id}/export")
    fun export(
        @PathVariable accommodationId: String,
        @PathVariable id: String,
    ): ResponseEntity<ByteArray> {
        val file = export.execute(EinvoiceCommand(accommodationId, id))
        return ResponseEntity
            .ok()
            .contentType(MediaType.parseMediaType(XLSX))
            .header(
                HttpHeaders.CONTENT_DISPOSITION,
                ContentDisposition
                    .attachment()
                    .filename(file.fileName)
                    .build()
                    .toString(),
            ).body(file.content)
    }

    @PostMapping("/{id}/manual-issued")
    fun manualIssued(
        @PathVariable accommodationId: String,
        @PathVariable id: String,
        @RequestBody request: ManualIssueRequest,
    ) = manualIssue
        .execute(
            RecordManualIssueCommand(
                accommodationId,
                id,
                request.serial,
                request.invoiceNo,
                request.lookupCode,
                request.lookupUrl,
                request.providerExternalId,
                request.issuedAt,
            ),
        ).response()

    @PostMapping("/{id}/preview")
    fun preview(
        @PathVariable accommodationId: String,
        @PathVariable id: String,
    ) = preview.execute(EinvoiceCommand(accommodationId, id)).response()

    @PostMapping("/{id}/issue")
    fun issue(
        @PathVariable accommodationId: String,
        @PathVariable id: String,
    ) = issue.execute(EinvoiceCommand(accommodationId, id)).response()

    @PostMapping("/{id}/reconcile")
    fun reconcile(
        @PathVariable accommodationId: String,
        @PathVariable id: String,
    ) = reconcile.execute(EinvoiceCommand(accommodationId, id)).response()

    @PostMapping("/{id}/cancel")
    fun cancel(
        @PathVariable accommodationId: String,
        @PathVariable id: String,
        @RequestBody(required = false) request: CancelEinvoiceRequest?,
    ) = cancel.execute(CancelEinvoiceCommand(accommodationId, id, request?.reason)).response()

    private companion object {
        const val XLSX = "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
    }
}
