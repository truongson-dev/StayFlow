package com.diid.stayflow.billing.application.port.outbound

import com.diid.stayflow.billing.domain.model.PaymentIdempotency

/** Durable request identity; stored atomically with the financial document. */
data class BillingAdjustmentRequestsRecord(
    val idempotency: PaymentIdempotency,
    val folioId: String,
)

interface BillingAdjustmentRequests {
    fun find(
        accommodationId: String,
        key: String,
    ): BillingAdjustmentRequestsRecord?

    fun insert(
        accommodationId: String,
        request: BillingAdjustmentRequestsRecord,
    )
}
