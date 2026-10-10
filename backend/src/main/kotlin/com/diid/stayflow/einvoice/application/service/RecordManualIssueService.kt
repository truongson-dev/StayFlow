package com.diid.stayflow.einvoice.application.service

import com.diid.stayflow.einvoice.application.command.RecordManualIssueCommand
import com.diid.stayflow.einvoice.application.port.inbound.RecordManualIssueUseCase
import com.diid.stayflow.einvoice.application.port.outbound.EinvoiceAudit
import com.diid.stayflow.einvoice.application.port.outbound.EinvoiceAuditEvent
import com.diid.stayflow.einvoice.application.port.outbound.EinvoiceUnitOfWork
import com.diid.stayflow.einvoice.domain.model.EinvoiceStatus
import com.diid.stayflow.einvoice.domain.model.EinvoiceStatusSource
import com.diid.stayflow.einvoice.domain.port.outbound.EinvoiceRepository
import com.diid.stayflow.einvoice.domain.service.EinvoiceInput
import com.diid.stayflow.einvoice.domain.service.EinvoiceRules

/**
 * The operator issued the invoice in the provider's portal (from the xlsx, or by signing the MISA draft) and records
 * its number here; no provider call, and an unknown outcome is settled by it.
 */
class RecordManualIssueService(
    private val work: EinvoiceUnitOfWork,
    private val access: EinvoiceAccess,
    private val invoices: EinvoiceRepository,
    private val ledger: EinvoiceLedger,
    private val drafts: EinvoiceDrafts,
    private val audit: EinvoiceAudit,
) : RecordManualIssueUseCase {
    override fun execute(command: RecordManualIssueCommand) =
        einvoiceOperation {
            val serial = EinvoiceInput.required("serial", command.serial, 40)
            val invoiceNo = EinvoiceInput.required("invoiceNo", command.invoiceNo, 40)
            val lookupCode = EinvoiceInput.optional("lookupCode", command.lookupCode, 120)
            val lookupUrl = EinvoiceInput.url("lookupUrl", command.lookupUrl, 500)
            val externalId = EinvoiceInput.optional("providerExternalId", command.providerExternalId, 120)
            work.execute {
                val scope = access.require(command.accommodationId, EinvoicePermission.INVOICE_ISSUE, write = true)
                val issuedAt = EinvoiceInput.notFuture("issuedAt", command.issuedAt, scope.now) ?: scope.now
                val invoice = ledger.require(scope.id, command.id, lock = true)
                EinvoiceRules.requireManualIssue(invoice)
                drafts.requireFollowing(invoice)
                val updated =
                    invoices.update(
                        invoice.copy(
                            status = EinvoiceStatus.ISSUED,
                            serial = serial,
                            invoiceNo = invoiceNo,
                            lookupCode = lookupCode,
                            lookupUrl = lookupUrl,
                            issuedAt = issuedAt,
                            statusSource = EinvoiceStatusSource.MANUAL_OPERATOR,
                            providerState =
                                invoice.providerState.copy(
                                    externalId = externalId ?: invoice.providerState.externalId,
                                    outcomeUnknown = false,
                                    nextReconcileAt = null,
                                    reconcileLeaseUntil = null,
                                ),
                            updatedAt = scope.now,
                        ),
                    )
                audit.record(
                    EinvoiceAuditEvent(
                        scope.id,
                        "einvoice.manual_issued",
                        scope.actor?.type ?: "SYSTEM",
                        scope.actor?.id,
                        "einvoice",
                        updated.id,
                        updated.updatedAt,
                        before = invoice.auditSnapshot(),
                        after = updated.auditSnapshot(),
                        links = updated.auditLinks(),
                    ),
                )
                ledger.result(updated)
            }
        }
}
