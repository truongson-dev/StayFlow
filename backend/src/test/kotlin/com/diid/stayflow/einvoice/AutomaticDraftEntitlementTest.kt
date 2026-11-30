package com.diid.stayflow.einvoice

import com.diid.stayflow.einvoice.application.command.CheckoutDraftVat
import com.diid.stayflow.einvoice.application.command.ReservationCheckoutDraftCommand
import com.diid.stayflow.einvoice.application.port.outbound.EinvoiceFinancialScopes
import com.diid.stayflow.einvoice.application.port.outbound.EinvoicePolicies
import com.diid.stayflow.einvoice.application.port.outbound.EinvoiceUnitOfWork
import com.diid.stayflow.einvoice.application.port.outbound.ReservationInvoiceJob
import com.diid.stayflow.einvoice.application.port.outbound.ReservationInvoiceQueue
import com.diid.stayflow.einvoice.application.service.EinvoiceAccess
import com.diid.stayflow.einvoice.application.service.EinvoiceDrafts
import com.diid.stayflow.einvoice.application.service.ProcessReservationCheckoutDraftsService
import com.diid.stayflow.einvoice.application.service.QueueReservationCheckoutDraftService
import com.diid.stayflow.einvoice.domain.model.EinvoiceAccommodation
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertNull
import org.junit.jupiter.api.Test
import org.mockito.Mockito.mock
import org.mockito.Mockito.verifyNoInteractions
import java.time.Clock
import java.time.Instant
import java.time.ZoneId
import java.time.ZoneOffset

/** Drafts StayFlow makes on its own after a checkout exist only while the property's plan includes e-invoicing. */
class AutomaticDraftEntitlementTest {
    private val now = Instant.parse("2026-10-29T03:00:00Z")
    private val clock = Clock.fixed(now, ZoneOffset.UTC)
    private var included = false
    private val access =
        EinvoiceAccess(
            { error("Automatic drafts have no actor") },
            { _, _, _ -> error("Automatic drafts are not actor actions") },
            { EinvoiceAccommodation(it, ZoneId.of("Asia/Ho_Chi_Minh"), true) },
            { accommodationId, permission -> included && accommodationId == "hotel" && permission == "einvoice.invoice.create" },
            clock,
        )
    private val work =
        object : EinvoiceUnitOfWork {
            override fun <T> execute(block: () -> T): T = block()

            override fun <T> executeNew(block: () -> T): T = block()
        }
    private val scopes = mock(EinvoiceFinancialScopes::class.java)
    private val drafts = mock(EinvoiceDrafts::class.java)

    private class Queue(
        var job: ReservationInvoiceJob?,
    ) : ReservationInvoiceQueue {
        val enqueued = mutableListOf<ReservationInvoiceJob>()
        var retried = false

        override fun enqueue(
            job: ReservationInvoiceJob,
            now: Instant,
        ) {
            enqueued += job
        }

        override fun next(now: Instant) = job

        override fun complete(job: ReservationInvoiceJob) {
            this.job = null
        }

        override fun retry(
            job: ReservationInvoiceJob,
            at: Instant,
        ) {
            retried = true
            this.job = null
        }
    }

    @Test fun `the automatic draft scope exists only while the plan includes e-invoicing`() {
        assertNull(access.automaticDraft("hotel"))
        included = true
        assertEquals("hotel", access.automaticDraft("hotel")!!.id)
    }

    @Test fun `a reservation checkout queues nothing and a queued job completes without a draft or a retry`() {
        val queue = Queue(ReservationInvoiceJob("hotel", "folio", "Demo Guest", CheckoutDraftVat(8)))
        val policies = EinvoicePolicies { error("No draft reads the VAT policy") }

        QueueReservationCheckoutDraftService(work, access, scopes, queue, policies, clock)
            .execute(ReservationCheckoutDraftCommand("hotel", "reservation"))
        assertEquals(1, ProcessReservationCheckoutDraftsService(work, access, scopes, queue, drafts, clock).execute())

        assertEquals(emptyList<ReservationInvoiceJob>(), queue.enqueued)
        assertNull(queue.job)
        assertEquals(false, queue.retried)
        verifyNoInteractions(scopes, drafts)
    }
}
