package com.diid.stayflow.einvoice.application.port.outbound

import com.diid.stayflow.einvoice.application.command.CheckoutDraftVat
import com.diid.stayflow.einvoice.application.command.CreateCheckoutDraftCommand
import java.time.Instant

data class CheckoutDraftJob(
    val command: CreateCheckoutDraftCommand,
    val attempts: Int,
)

interface CheckoutDraftQueue {
    fun enqueue(
        command: CreateCheckoutDraftCommand,
        now: Instant,
    )

    /** Non-locking read for the immediate post-commit attempt; absence means no queued policy. */
    fun capturedVat(
        accommodationId: String,
        bookingId: String,
    ): CheckoutDraftVat?

    /** Locks one due row until the caller's transaction ends; other workers skip it. */
    fun next(now: Instant): CheckoutDraftJob?

    fun complete(job: CheckoutDraftJob)

    fun retry(
        job: CheckoutDraftJob,
        nextAttemptAt: Instant,
    )
}
