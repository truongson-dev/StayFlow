package com.diid.stayflow.einvoice.application.service

import com.diid.stayflow.einvoice.application.port.inbound.ReconcileDueEinvoicesUseCase
import com.diid.stayflow.einvoice.application.port.outbound.EinvoiceAudit
import com.diid.stayflow.einvoice.application.port.outbound.EinvoiceAuditEvent
import com.diid.stayflow.einvoice.application.port.outbound.EinvoiceUnitOfWork
import com.diid.stayflow.einvoice.domain.model.EinvoiceStatus
import com.diid.stayflow.einvoice.domain.model.ProviderAction
import com.diid.stayflow.einvoice.domain.port.outbound.EinvoiceRef
import com.diid.stayflow.einvoice.domain.port.outbound.EinvoiceRepository
import java.time.Clock
import java.time.Duration
import java.time.Instant

/**
 * Job of DiPMS `recoverPending`: an ISSUING claim past its deadline fails as outcome unknown; a due PROCESSING
 * invoice is leased for 30 s and reconciled, failing after 20 attempts and retrying 60 s after an error.
 * AWAITING_SIGNATURE is never scanned. Per-invoice failures are kept in the attempt log and never stop the run.
 */
class ReconcileDueEinvoicesService(
    private val work: EinvoiceUnitOfWork,
    private val access: EinvoiceAccess,
    private val invoices: EinvoiceRepository,
    private val desk: MisaDesk,
    private val reconciler: MisaReconciler,
    private val clock: Clock,
    private val audit: EinvoiceAudit,
    private val failures: EinvoiceFailureNotices,
) : ReconcileDueEinvoicesUseCase {
    override fun execute(): Int {
        val now = clock.instant()
        var handled = invoices.staleIssuing(now, LIMIT).count { failStale(it, now) }
        invoices.dueProcessing(now, (LIMIT - handled).coerceAtLeast(0)).forEach { ref ->
            if (runCatching { desk.serialized(ref.accommodationId, ref.serial) { reconcileDue(ref, now) } }.getOrDefault(false)) handled++
        }
        return handled
    }

    private fun failStale(
        ref: EinvoiceRef,
        now: Instant,
    ): Boolean =
        work.execute {
            val invoice = invoices.find(ref.accommodationId, ref.id, lock = true) ?: return@execute false
            val provider = invoice.providerState
            val due = provider.nextReconcileAt?.let { !it.isAfter(now) } ?: false
            if (invoice.status != EinvoiceStatus.ISSUING || provider.transactionId != null || !due) return@execute false
            val failed =
                invoices.update(
                    invoice.copy(
                        status = EinvoiceStatus.FAILED,
                        providerState = provider.copy(outcomeUnknown = true, externalId = provider.refId, nextReconcileAt = null),
                        updatedAt = now,
                    ),
                )
            failures.moved(invoice.status, failed, null)
            audit.record(
                EinvoiceAuditEvent(
                    ref.accommodationId,
                    "einvoice.reconcile_failed",
                    "SYSTEM",
                    null,
                    "einvoice",
                    invoice.id,
                    clock.instant(),
                    before = invoice.auditSnapshot(),
                    after =
                        mapOf("status" to "FAILED"),
                    links = invoice.auditLinks(),
                    reason = "MISA_ISSUE_STALE",
                ),
            )
            val calls = desk.calls(ref.accommodationId, ref.id, desk.mode(ref.accommodationId))
            calls.note(ProviderAction.RECONCILE, "MISA_ISSUE_STALE", "The MISA submission stopped before it finished; reconcile by RefID")
            desk.run(calls) {}
            true
        }

    private fun reconcileDue(
        ref: EinvoiceRef,
        now: Instant,
    ): Boolean {
        val leaseUntil = now.plus(LEASE)
        if (!work.execute { invoices.leaseReconcile(ref.accommodationId, ref.id, now, leaseUntil) }) return false
        try {
            val exhausted =
                work.execute {
                    val invoice = invoices.find(ref.accommodationId, ref.id, lock = true) ?: return@execute true
                    if (invoice.providerState.reconcileAttempts < MAX_ATTEMPTS) return@execute false
                    val failed =
                        invoices.update(
                            invoice.copy(
                                status = EinvoiceStatus.FAILED,
                                providerState = invoice.providerState.copy(nextReconcileAt = null, reconcileLeaseUntil = null),
                                updatedAt = clock.instant(),
                            ),
                        )
                    failures.moved(invoice.status, failed, null)
                    audit.record(
                        EinvoiceAuditEvent(
                            ref.accommodationId,
                            "einvoice.reconcile_failed",
                            "SYSTEM",
                            null,
                            "einvoice",
                            invoice.id,
                            clock.instant(),
                            before = invoice.auditSnapshot(),
                            after =
                                mapOf("status" to "FAILED"),
                            links = invoice.auditLinks(),
                            reason = "MISA_RECONCILE_LIMIT",
                        ),
                    )
                    val calls = desk.calls(ref.accommodationId, ref.id, desk.mode(ref.accommodationId))
                    calls.note(ProviderAction.RECONCILE, "MISA_RECONCILE_LIMIT", "Automatic reconcile gave up after $MAX_ATTEMPTS attempts")
                    desk.run(calls) {}
                    true
                }
            if (!exhausted) {
                reconciler.reconcile(work.execute { access.system(ref.accommodationId, write = false) }.accommodation, ref.id)
            }
        } catch (failure: RuntimeException) {
            work.execute {
                val invoice = invoices.find(ref.accommodationId, ref.id, lock = true)
                if (invoice != null && invoice.status == EinvoiceStatus.PROCESSING) {
                    invoices.update(
                        invoice.copy(
                            providerState = invoice.providerState.copy(nextReconcileAt = clock.instant().plus(RETRY_DELAY)),
                            updatedAt = clock.instant(),
                        ),
                    )
                }
            }
        } finally {
            work.execute { invoices.releaseLease(ref.accommodationId, ref.id, leaseUntil) }
        }
        return true
    }

    private companion object {
        const val LIMIT = 20
        const val MAX_ATTEMPTS = 20
        val LEASE: Duration = Duration.ofSeconds(30)
        val RETRY_DELAY: Duration = Duration.ofSeconds(60)
    }
}
