package com.diid.stayflow.einvoice.application.service

import com.diid.stayflow.einvoice.application.command.EinvoiceCommand
import com.diid.stayflow.einvoice.application.port.inbound.ExportEinvoiceUseCase
import com.diid.stayflow.einvoice.application.port.outbound.EinvoiceAudit
import com.diid.stayflow.einvoice.application.port.outbound.EinvoiceAuditEvent
import com.diid.stayflow.einvoice.application.port.outbound.EinvoiceUnitOfWork
import com.diid.stayflow.einvoice.application.port.outbound.EinvoiceWorkbook
import com.diid.stayflow.einvoice.application.result.EinvoiceExportResult
import com.diid.stayflow.einvoice.domain.model.EinvoiceStatus
import com.diid.stayflow.einvoice.domain.port.outbound.EinvoiceRepository
import com.diid.stayflow.einvoice.domain.service.EinvoiceRules

/**
 * Any invoice but a CANCELLED one exports; the first export of a DRAFT moves it to EXPORTED. A booking invoice that
 * follows its folio is rebuilt from it first.
 */
class ExportEinvoiceService(
    private val work: EinvoiceUnitOfWork,
    private val access: EinvoiceAccess,
    private val invoices: EinvoiceRepository,
    private val ledger: EinvoiceLedger,
    private val workbook: EinvoiceWorkbook,
    private val drafts: EinvoiceDrafts,
    private val audit: EinvoiceAudit,
) : ExportEinvoiceUseCase {
    override fun execute(command: EinvoiceCommand) =
        einvoiceOperation {
            work.execute {
                val scope = access.require(command.accommodationId, EinvoicePermission.INVOICE_UPDATE, write = true)
                val locked = ledger.require(scope.id, command.id, lock = true)
                EinvoiceRules.requireExportable(locked)
                val invoice = drafts.follow(scope, locked)
                val content = workbook.render(invoice, ledger.bookingCode(invoice))
                if (invoice.status == EinvoiceStatus.DRAFT) {
                    invoice.status.requireMoveTo(EinvoiceStatus.EXPORTED)
                    invoices.update(invoice.copy(status = EinvoiceStatus.EXPORTED, exportedAt = scope.now, updatedAt = scope.now))
                    audit.record(
                        EinvoiceAuditEvent(
                            scope.id,
                            "einvoice.exported",
                            scope.actor?.type ?: "SYSTEM",
                            scope.actor?.id,
                            "einvoice",
                            invoice.id,
                            scope.now,
                            before =
                                mapOf("status" to invoice.status.name),
                            after = mapOf("status" to "EXPORTED"),
                            links = invoice.auditLinks(),
                        ),
                    )
                }
                EinvoiceExportResult("einvoice-${invoice.code}.xlsx", content)
            }
        }
}
