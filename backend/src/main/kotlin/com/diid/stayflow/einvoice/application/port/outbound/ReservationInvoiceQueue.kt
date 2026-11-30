package com.diid.stayflow.einvoice.application.port.outbound

import com.diid.stayflow.einvoice.application.command.CheckoutDraftVat
import java.time.Instant

data class ReservationInvoiceJob(
    val accommodationId: String,
    val folioId: String,
    val buyerName: String?,
    val vat: CheckoutDraftVat,
    val attempts: Int = 0,
)

interface ReservationInvoiceQueue {
    fun enqueue(
        job: ReservationInvoiceJob,
        now: Instant,
    )

    fun next(now: Instant): ReservationInvoiceJob?

    fun complete(job: ReservationInvoiceJob)

    fun retry(
        job: ReservationInvoiceJob,
        at: Instant,
    )
}
