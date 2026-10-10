package com.diid.stayflow.einvoice.application.service

import com.diid.stayflow.einvoice.application.command.EinvoiceCommand
import com.diid.stayflow.einvoice.application.port.inbound.PreviewEinvoiceUseCase
import com.diid.stayflow.einvoice.application.port.outbound.EinvoiceAudit
import com.diid.stayflow.einvoice.application.port.outbound.EinvoiceAuditEvent
import com.diid.stayflow.einvoice.application.port.outbound.EinvoiceProviderGateway
import com.diid.stayflow.einvoice.application.port.outbound.EinvoiceUnitOfWork
import com.diid.stayflow.einvoice.application.port.outbound.ProviderGatewayFailure
import com.diid.stayflow.einvoice.domain.exception.providerError
import com.diid.stayflow.einvoice.domain.exception.providerNotConfigured
import com.diid.stayflow.einvoice.domain.model.EinvoiceStatus
import com.diid.stayflow.einvoice.domain.model.ProviderAction
import com.diid.stayflow.einvoice.domain.port.outbound.EinvoiceRepository
import com.diid.stayflow.einvoice.domain.service.EinvoiceRules
import java.time.Duration

/**
 * Checks that the invoice's serial and template are in MISA's current catalog, then asks MISA for an unpublished
 * view; success moves the invoice to REVIEWED with a five-minute preview link. A FAILED invoice that MISA already
 * gave a TransactionID is reconciled first (E5): only an explicit MISA rejection lets it be previewed and sent again,
 * any other outcome is returned as reconciled.
 */
class PreviewEinvoiceService(
    private val work: EinvoiceUnitOfWork,
    private val access: EinvoiceAccess,
    private val invoices: EinvoiceRepository,
    private val ledger: EinvoiceLedger,
    private val desk: MisaDesk,
    private val gateway: EinvoiceProviderGateway,
    private val reconciler: MisaReconciler,
    private val drafts: EinvoiceDrafts,
    private val audit: EinvoiceAudit,
) : PreviewEinvoiceUseCase {
    override fun execute(command: EinvoiceCommand) =
        einvoiceOperation {
            val (scope, serial) =
                work.execute {
                    val scope = access.require(command.accommodationId, EinvoicePermission.INVOICE_ISSUE, write = true)
                    val invoice = ledger.require(scope.id, command.id)
                    EinvoiceRules.requirePreviewable(invoice)
                    scope to invoice.serial
                }
            desk.serialized(scope.id, serial) {
                if (EinvoiceRules.requiresProviderCheck(work.execute { ledger.require(scope.id, command.id) })) {
                    val reconciled = reconciler.reconcile(scope.accommodation, command.id, scope.caller)
                    if (reconciled.status != EinvoiceStatus.FAILED) return@serialized work.execute { ledger.result(reconciled) }
                }
                val (invoice, connection) =
                    work.execute {
                        val locked = ledger.require(scope.id, command.id, lock = true)
                        EinvoiceRules.requirePreviewable(locked)
                        // MISA previews what would be issued: a booking invoice shows its folio as it is now.
                        val invoice = drafts.follow(scope, locked)
                        EinvoiceRules.requireProviderPayload(invoice)
                        invoice to desk.connection(scope.id)
                    }
                val today = scope.accommodation.today(access.now())
                val calls = desk.calls(scope.id, invoice.id, connection.mode)
                val url =
                    try {
                        desk.run(calls) {
                            val templates =
                                calls.call(
                                    ProviderAction.TEMPLATES,
                                    mapOf("year" to today.year),
                                    { mapOf("count" to it.size) },
                                ) { gateway.templates(connection, today.year) }
                            val available =
                                templates.any {
                                    it.serial == invoice.serial && (it.template.isEmpty() || it.template == invoice.template)
                                }
                            if (!available) {
                                providerNotConfigured(
                                    "The serial and template are not in MISA's current catalog",
                                    mapOf("providerCode" to "MISA_TEMPLATE_NOT_AVAILABLE"),
                                )
                            }
                            calls.call(ProviderAction.PREVIEW, desk.summary(invoice)) { gateway.preview(connection, invoice, today) }
                        }
                    } catch (failure: ProviderGatewayFailure) {
                        providerError(failure.code, failure.message ?: failure.code)
                    }
                work.execute {
                    val current = ledger.require(scope.id, command.id, lock = true)
                    EinvoiceRules.requirePreviewable(current)
                    val now = access.now()
                    val updated =
                        invoices.update(
                            current.copy(
                                status = EinvoiceStatus.REVIEWED,
                                providerState =
                                    current.providerState.copy(
                                        previewUrl = url,
                                        previewExpiresAt = now.plus(PREVIEW_TTL),
                                        transactionId = null,
                                    ),
                                updatedAt = now,
                            ),
                        )
                    audit.record(
                        EinvoiceAuditEvent(
                            scope.id,
                            "einvoice.reviewed",
                            scope.actor?.type ?: "SYSTEM",
                            scope.actor?.id,
                            "einvoice",
                            updated.id,
                            updated.updatedAt,
                            before = current.auditSnapshot(),
                            after = updated.auditSnapshot(),
                            links = updated.auditLinks(),
                        ),
                    )
                    ledger.result(updated)
                }
            }
        }

    private companion object {
        val PREVIEW_TTL: Duration = Duration.ofMinutes(5)
    }
}
