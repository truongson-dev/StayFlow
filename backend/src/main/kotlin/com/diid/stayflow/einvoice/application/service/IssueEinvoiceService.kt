package com.diid.stayflow.einvoice.application.service

import com.diid.stayflow.einvoice.application.command.EinvoiceCommand
import com.diid.stayflow.einvoice.application.port.inbound.IssueEinvoiceUseCase
import com.diid.stayflow.einvoice.application.port.outbound.EinvoiceAudit
import com.diid.stayflow.einvoice.application.port.outbound.EinvoiceAuditEvent
import com.diid.stayflow.einvoice.application.port.outbound.EinvoiceProviderGateway
import com.diid.stayflow.einvoice.application.port.outbound.EinvoiceUnitOfWork
import com.diid.stayflow.einvoice.application.port.outbound.MisaConnection
import com.diid.stayflow.einvoice.application.port.outbound.ProviderGatewayFailure
import com.diid.stayflow.einvoice.application.result.EinvoiceResult
import com.diid.stayflow.einvoice.domain.exception.conflict
import com.diid.stayflow.einvoice.domain.exception.outcomeUnknown
import com.diid.stayflow.einvoice.domain.exception.providerError
import com.diid.stayflow.einvoice.domain.model.Einvoice
import com.diid.stayflow.einvoice.domain.model.EinvoiceStatus
import com.diid.stayflow.einvoice.domain.model.EinvoiceStatusSource
import com.diid.stayflow.einvoice.domain.model.ProviderAction
import com.diid.stayflow.einvoice.domain.port.outbound.EinvoiceRepository
import com.diid.stayflow.einvoice.domain.service.EinvoiceRules
import java.time.Duration
import java.util.UUID

/**
 * REVIEWED → ISSUING by a committed conditional claim, then MISA WebApp `insertone`. Success waits for the hotel's
 * signature (AWAITING_SIGNATURE); a connection or HTTP failure leaves the outcome unknown and blocks retries until a
 * reconcile settles it, an explicit refusal fails the invoice under a new RefID (E6). A repeated call on a submitted invoice returns it unchanged.
 */
class IssueEinvoiceService(
    private val work: EinvoiceUnitOfWork,
    private val access: EinvoiceAccess,
    private val invoices: EinvoiceRepository,
    private val ledger: EinvoiceLedger,
    private val desk: MisaDesk,
    private val gateway: EinvoiceProviderGateway,
    private val drafts: EinvoiceDrafts,
    private val audit: EinvoiceAudit,
    private val failures: EinvoiceFailureNotices,
) : IssueEinvoiceUseCase {
    override fun execute(command: EinvoiceCommand) =
        einvoiceOperation {
            val prepared =
                work.execute {
                    val scope = access.require(command.accommodationId, EinvoicePermission.INVOICE_ISSUE, write = true)
                    val invoice = ledger.require(scope.id, command.id)
                    if (EinvoiceRules.requireIssuable(
                            invoice,
                        )
                    ) {
                        Prepared(scope, invoice.serial, null)
                    } else {
                        Prepared(scope, "", ledger.result(invoice))
                    }
                }
            prepared.done ?: issue(prepared.scope, prepared.serial, command.id)
        }

    private fun issue(
        scope: EinvoiceScope,
        serial: String,
        id: String,
    ): EinvoiceResult =
        desk.serialized(scope.id, serial) {
            val claim =
                work.execute {
                    val invoice = ledger.require(scope.id, id, lock = true)
                    if (!EinvoiceRules.requireIssuable(invoice)) return@execute Claim(invoice, null, ledger.result(invoice))
                    drafts.requireFollowing(invoice)
                    EinvoiceRules.requireProviderPayload(invoice)
                    val connection = desk.connection(scope.id)
                    val now = access.now()
                    if (!invoices.claimIssuing(scope.id, invoice.id, now.plus(STALE_ISSUING), now)) {
                        conflict("The invoice is being issued by another request")
                    }
                    audit.record(
                        EinvoiceAuditEvent(
                            scope.id,
                            "einvoice.issue_started",
                            scope.actor?.type ?: "SYSTEM",
                            scope.actor?.id,
                            "einvoice",
                            invoice.id,
                            now,
                            before =
                                mapOf("status" to invoice.status.name),
                            after = mapOf("status" to "ISSUING"),
                            links = invoice.auditLinks(),
                        ),
                    )
                    Claim(invoice, connection, null)
                }
            claim.done ?: submit(scope, claim)
        }

    private fun submit(
        scope: EinvoiceScope,
        claim: Claim,
    ): EinvoiceResult {
        val invoice = claim.invoice
        val connection = requireNotNull(claim.connection)
        val calls = desk.calls(scope.id, invoice.id, connection.mode)
        try {
            desk.run(calls) {
                calls.call(ProviderAction.ISSUE, desk.summary(invoice)) {
                    gateway.submitDraft(connection, invoice, scope.accommodation.today(access.now()))
                }
            }
        } catch (failure: ProviderGatewayFailure) {
            work.execute {
                val current = ledger.require(scope.id, invoice.id, lock = true)
                if (current.status == EinvoiceStatus.ISSUING) {
                    val failed =
                        invoices.update(
                            current.copy(
                                status = EinvoiceStatus.FAILED,
                                providerState =
                                    if (failure.ambiguous) {
                                        current.providerState.copy(
                                            outcomeUnknown = true,
                                            externalId = current.providerState.refId,
                                            nextReconcileAt = null,
                                        )
                                    } else {
                                        current.providerState.rejected(UUID.randomUUID().toString())
                                    },
                                updatedAt = access.now(),
                            ),
                        )
                    failures.moved(current.status, failed, scope.actor?.type)
                    audit.record(
                        EinvoiceAuditEvent(
                            scope.id,
                            "einvoice.issue_failed",
                            scope.actor?.type ?: "SYSTEM",
                            scope.actor?.id,
                            "einvoice",
                            failed.id,
                            failed.updatedAt,
                            before = current.auditSnapshot(),
                            after = failed.auditSnapshot(),
                            links = failed.auditLinks(),
                            details =
                                mapOf("providerCode" to failure.code),
                        ),
                    )
                }
            }
            if (failure.ambiguous) outcomeUnknown()
            providerError(failure.code, failure.message ?: failure.code)
        }
        return work.execute {
            val current = ledger.require(scope.id, invoice.id, lock = true)
            EinvoiceRules.requireReconcileMove(current, EinvoiceStatus.AWAITING_SIGNATURE)
            val updated =
                invoices.update(
                    current.copy(
                        status = EinvoiceStatus.AWAITING_SIGNATURE,
                        statusSource = EinvoiceStatusSource.PROVIDER_API,
                        providerState =
                            current.providerState.copy(
                                externalId = current.providerState.refId,
                                outcomeUnknown = false,
                                nextReconcileAt = null,
                                reconcileAttempts = 0,
                            ),
                        updatedAt = access.now(),
                    ),
                )
            audit.record(
                EinvoiceAuditEvent(
                    scope.id,
                    "einvoice.submitted",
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

    private class Prepared(
        val scope: EinvoiceScope,
        val serial: String,
        val done: EinvoiceResult?,
    )

    private class Claim(
        val invoice: Einvoice,
        val connection: MisaConnection?,
        val done: EinvoiceResult?,
    )

    private companion object {
        val STALE_ISSUING: Duration = Duration.ofMinutes(5)
    }
}
