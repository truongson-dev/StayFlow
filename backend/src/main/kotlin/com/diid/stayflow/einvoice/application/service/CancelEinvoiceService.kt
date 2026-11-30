package com.diid.stayflow.einvoice.application.service

import com.diid.stayflow.einvoice.application.command.CancelEinvoiceCommand
import com.diid.stayflow.einvoice.application.port.inbound.CancelEinvoiceUseCase
import com.diid.stayflow.einvoice.application.port.outbound.EinvoiceAudit
import com.diid.stayflow.einvoice.application.port.outbound.EinvoiceAuditEvent
import com.diid.stayflow.einvoice.application.port.outbound.EinvoiceUnitOfWork
import com.diid.stayflow.einvoice.domain.exception.invalidField
import com.diid.stayflow.einvoice.domain.model.EinvoiceStatus
import com.diid.stayflow.einvoice.domain.port.outbound.EinvoiceRepository
import com.diid.stayflow.einvoice.domain.service.EinvoiceRules

/**
 * Cancel with a reason. MISA is settled by hand: for an invoice MISA holds, the operator first deletes the unsigned
 * draft or cancels the invoice in MISA; nothing is sent to MISA from here.
 */
class CancelEinvoiceService(
    private val work: EinvoiceUnitOfWork,
    private val access: EinvoiceAccess,
    private val invoices: EinvoiceRepository,
    private val ledger: EinvoiceLedger,
    private val audit: EinvoiceAudit,
) : CancelEinvoiceUseCase {
    override fun execute(command: CancelEinvoiceCommand) =
        einvoiceOperation {
            if ((command.reason?.trim()?.length ?: 0) > MAX_REASON) invalidField("reason", "reason must be at most $MAX_REASON characters")
            work.execute {
                val scope = access.require(command.accommodationId, EinvoicePermission.INVOICE_CANCEL, write = true)
                val invoice = ledger.require(scope.id, command.id, lock = true)
                val reason = EinvoiceRules.requireCancellable(invoice, command.reason)
                val updated =
                    invoices.update(
                        invoice.copy(
                            status = EinvoiceStatus.CANCELLED,
                            cancelReason = reason,
                            providerState =
                                invoice.providerState.copy(outcomeUnknown = false, nextReconcileAt = null, reconcileLeaseUntil = null),
                            updatedAt = scope.now,
                        ),
                    )
                audit.record(
                    EinvoiceAuditEvent(
                        scope.id,
                        "einvoice.cancelled",
                        scope.actor?.type ?: "SYSTEM",
                        scope.actor?.id,
                        "einvoice",
                        updated.id,
                        updated.updatedAt,
                        before = invoice.auditSnapshot(),
                        after = updated.auditSnapshot(),
                        links = updated.auditLinks(),
                        reason = reason,
                    ),
                )
                ledger.result(updated)
            }
        }

    private companion object {
        const val MAX_REASON = 500
    }
}
