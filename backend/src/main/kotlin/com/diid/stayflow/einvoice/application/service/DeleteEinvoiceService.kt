package com.diid.stayflow.einvoice.application.service

import com.diid.stayflow.einvoice.application.command.EinvoiceCommand
import com.diid.stayflow.einvoice.application.port.inbound.DeleteEinvoiceUseCase
import com.diid.stayflow.einvoice.application.port.outbound.EinvoiceAudit
import com.diid.stayflow.einvoice.application.port.outbound.EinvoiceAuditEvent
import com.diid.stayflow.einvoice.application.port.outbound.EinvoiceUnitOfWork
import com.diid.stayflow.einvoice.domain.port.outbound.EinvoiceRepository
import com.diid.stayflow.einvoice.domain.port.outbound.ProviderAttemptRepository
import com.diid.stayflow.einvoice.domain.service.EinvoiceRules

/** Only an untouched DRAFT or a local CANCELLED invoice that never left StayFlow; its lines go with it. */
class DeleteEinvoiceService(
    private val work: EinvoiceUnitOfWork,
    private val access: EinvoiceAccess,
    private val invoices: EinvoiceRepository,
    private val attempts: ProviderAttemptRepository,
    private val ledger: EinvoiceLedger,
    private val audit: EinvoiceAudit,
) : DeleteEinvoiceUseCase {
    override fun execute(command: EinvoiceCommand) =
        einvoiceOperation {
            work.execute {
                val scope = access.require(command.accommodationId, EinvoicePermission.INVOICE_UPDATE, write = true)
                val invoice = ledger.require(scope.id, command.id, lock = true)
                EinvoiceRules.requireDeletable(invoice, attempts.exists(scope.id, invoice.id))
                invoices.delete(scope.id, invoice.id)
                audit.record(
                    EinvoiceAuditEvent(
                        scope.id,
                        "einvoice.deleted",
                        scope.actor?.type ?: "SYSTEM",
                        scope.actor?.id,
                        "einvoice",
                        invoice.id,
                        scope.now,
                        before = invoice.auditSnapshot(),
                        after = emptyMap(),
                        links = invoice.auditLinks(),
                    ),
                )
            }
        }
}
