package com.diid.stayflow.einvoice.application.service

import com.diid.stayflow.einvoice.application.port.inbound.ProcessReservationCheckoutDraftsUseCase
import com.diid.stayflow.einvoice.application.port.outbound.EinvoiceFinancialScopes
import com.diid.stayflow.einvoice.application.port.outbound.EinvoiceUnitOfWork
import com.diid.stayflow.einvoice.application.port.outbound.ReservationInvoiceQueue
import java.time.Clock

class ProcessReservationCheckoutDraftsService(
    private val work: EinvoiceUnitOfWork,
    private val access: EinvoiceAccess,
    private val scopes: EinvoiceFinancialScopes,
    private val queue: ReservationInvoiceQueue,
    private val drafts: EinvoiceDrafts,
    private val clock: Clock,
) : ProcessReservationCheckoutDraftsUseCase {
    override fun execute(): Int {
        var processed = 0
        repeat(25) {
            val found =
                work.executeNew {
                    val job = queue.next(clock.instant()) ?: return@executeNew false
                    try {
                        val ready =
                            work.executeNew draft@{
                                // A plan without e-invoicing makes no draft: the job is done, not retried.
                                val scope = access.automaticDraft(job.accommodationId) ?: return@draft true
                                val financial = scopes.read(scope.id, job.folioId)
                                if (!financial.checkoutComplete) return@draft false
                                drafts.checkoutFinancial(scope, financial, job.buyerName, job.vat)
                                true
                            }
                        if (ready) queue.complete(job) else queue.retry(job, clock.instant().plusSeconds(30))
                    } catch (_: RuntimeException) {
                        queue.retry(job, clock.instant().plusSeconds(minOf(3600L, 30L shl minOf(job.attempts, 7))))
                    }
                    true
                }
            if (!found) return processed
            processed++
        }
        return processed
    }
}
