package com.diid.stayflow.einvoice

import com.diid.stayflow.einvoice.application.command.CreateCheckoutDraftCommand
import com.diid.stayflow.einvoice.application.port.inbound.CreateCheckoutDraftUseCase
import com.diid.stayflow.einvoice.application.port.outbound.CheckoutDraftJob
import com.diid.stayflow.einvoice.application.port.outbound.CheckoutDraftQueue
import com.diid.stayflow.einvoice.application.port.outbound.EinvoiceUnitOfWork
import com.diid.stayflow.einvoice.application.service.ProcessCheckoutDraftsService
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertNull
import org.junit.jupiter.api.Test
import java.time.Clock
import java.time.Instant
import java.time.ZoneOffset

class CheckoutDraftRetryTest {
    @Test fun `failed draft remains due later and a recovered worker removes the intent`() {
        val now = Instant.parse("2026-10-10T00:00:00Z")
        val queue = Queue(CheckoutDraftJob(CreateCheckoutDraftCommand("hotel", "booking", "Demo Guest"), 0), now)
        val work =
            object : EinvoiceUnitOfWork {
                override fun <T> execute(block: () -> T): T = block()

                override fun <T> executeNew(block: () -> T): T = block()
            }
        val failing =
            ProcessCheckoutDraftsService(work, queue, CreateCheckoutDraftUseCase { error("unavailable") }, Clock.fixed(now, ZoneOffset.UTC))
        assertEquals(1, failing.execute())
        assertEquals(1, queue.job?.attempts)
        assertEquals(now.plusSeconds(30), queue.due)
        assertEquals(0, failing.execute())
        val recovered =
            ProcessCheckoutDraftsService(work, queue, CreateCheckoutDraftUseCase { emptyList() }, Clock.fixed(queue.due, ZoneOffset.UTC))
        assertEquals(1, recovered.execute())
        assertNull(queue.job)
        assertEquals(0, recovered.execute())
    }

    private class Queue(
        var job: CheckoutDraftJob?,
        var due: Instant,
    ) : CheckoutDraftQueue {
        override fun enqueue(
            command: CreateCheckoutDraftCommand,
            now: Instant,
        ) = error("unused")

        override fun capturedVat(
            accommodationId: String,
            bookingId: String,
        ) = job?.command?.capturedVat

        override fun next(now: Instant): CheckoutDraftJob? = job?.takeIf { !due.isAfter(now) }

        override fun complete(job: CheckoutDraftJob) {
            this.job = null
        }

        override fun retry(
            job: CheckoutDraftJob,
            nextAttemptAt: Instant,
        ) {
            this.job = job.copy(attempts = job.attempts + 1)
            due = nextAttemptAt
        }
    }
}
