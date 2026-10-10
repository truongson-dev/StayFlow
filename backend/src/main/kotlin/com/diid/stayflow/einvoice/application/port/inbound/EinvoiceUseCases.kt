package com.diid.stayflow.einvoice.application.port.inbound

import com.diid.stayflow.einvoice.application.command.CancelEinvoiceCommand
import com.diid.stayflow.einvoice.application.command.CreateEinvoiceCommand
import com.diid.stayflow.einvoice.application.command.EinvoiceCommand
import com.diid.stayflow.einvoice.application.command.RecordManualIssueCommand
import com.diid.stayflow.einvoice.application.command.UpdateEinvoiceCommand
import com.diid.stayflow.einvoice.application.query.AccommodationEinvoiceQuery
import com.diid.stayflow.einvoice.application.query.EinvoiceQuery
import com.diid.stayflow.einvoice.application.query.ListEinvoicesQuery
import com.diid.stayflow.einvoice.application.result.EinvoiceExportResult
import com.diid.stayflow.einvoice.application.result.EinvoicePageResult
import com.diid.stayflow.einvoice.application.result.EinvoiceResult
import com.diid.stayflow.einvoice.application.result.EinvoiceSummaryResult

// Actor-facing use cases: each resolves the current identity and authorizes it for the accommodation.

fun interface ListEinvoicesUseCase {
    fun execute(query: ListEinvoicesQuery): EinvoicePageResult
}

fun interface SummarizeEinvoicesUseCase {
    fun execute(query: AccommodationEinvoiceQuery): EinvoiceSummaryResult
}

fun interface ReadEinvoiceUseCase {
    fun execute(query: EinvoiceQuery): EinvoiceResult
}

fun interface CreateEinvoiceUseCase {
    fun execute(command: CreateEinvoiceCommand): EinvoiceResult
}

fun interface UpdateEinvoiceUseCase {
    fun execute(command: UpdateEinvoiceCommand): EinvoiceResult
}

fun interface DeleteEinvoiceUseCase {
    fun execute(command: EinvoiceCommand)
}

/** Renders the xlsx and moves a DRAFT to EXPORTED. */
fun interface ExportEinvoiceUseCase {
    fun execute(command: EinvoiceCommand): EinvoiceExportResult
}

fun interface RecordManualIssueUseCase {
    fun execute(command: RecordManualIssueCommand): EinvoiceResult
}

fun interface PreviewEinvoiceUseCase {
    fun execute(command: EinvoiceCommand): EinvoiceResult
}

fun interface IssueEinvoiceUseCase {
    fun execute(command: EinvoiceCommand): EinvoiceResult
}

fun interface ReconcileEinvoiceUseCase {
    fun execute(command: EinvoiceCommand): EinvoiceResult
}

fun interface CancelEinvoiceUseCase {
    fun execute(command: CancelEinvoiceCommand): EinvoiceResult
}
