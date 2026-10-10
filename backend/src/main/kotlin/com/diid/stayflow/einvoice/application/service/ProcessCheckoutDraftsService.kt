package com.diid.stayflow.einvoice.application.service

import com.diid.stayflow.einvoice.application.port.inbound.CreateCheckoutDraftUseCase
import com.diid.stayflow.einvoice.application.port.inbound.ProcessCheckoutDraftsUseCase
import com.diid.stayflow.einvoice.application.port.outbound.CheckoutDraftQueue
import com.diid.stayflow.einvoice.application.port.outbound.EinvoiceUnitOfWork
import java.time.Clock

/** Each job locks independently; draft creation owns a separate transaction so failures cannot poison the retry write. */
class ProcessCheckoutDraftsService(
    private val work: EinvoiceUnitOfWork,
    private val queue: CheckoutDraftQueue,
    private val drafts: CreateCheckoutDraftUseCase,
    private val clock: Clock,
) : ProcessCheckoutDraftsUseCase {
    override fun execute(): Int {
        var processed = 0
        repeat(25) {
            val found =
                work.executeNew {
                    val job = queue.next(clock.instant()) ?: return@executeNew false
                    try {
                        drafts.execute(job.command)
                        queue.complete(job)
                    } catch (_: RuntimeException) {
                        // Retain every failed job, with a bounded backoff; no buyer data or provider payload in error logs.
                        val seconds = minOf(3600L, 30L shl minOf(job.attempts, 7))
                        queue.retry(job, clock.instant().plusSeconds(seconds))
                    }
                    true
                }
            if (!found) return processed
            processed++
        }
        return processed
    }
}
