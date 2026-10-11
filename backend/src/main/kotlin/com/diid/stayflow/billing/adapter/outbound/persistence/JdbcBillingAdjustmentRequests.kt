package com.diid.stayflow.billing.adapter.outbound.persistence

import com.diid.stayflow.billing.application.port.outbound.BillingAdjustmentRequests
import com.diid.stayflow.billing.application.port.outbound.BillingAdjustmentRequestsRecord
import com.diid.stayflow.billing.domain.model.PaymentIdempotency
import org.springframework.jdbc.core.JdbcTemplate

class JdbcBillingAdjustmentRequests(
    private val jdbc: JdbcTemplate,
) : BillingAdjustmentRequests {
    override fun find(
        accommodationId: String,
        key: String,
    ): BillingAdjustmentRequestsRecord? =
        jdbc
            .query(
                "SELECT request_fingerprint, folio_id FROM billing_adjustment_requests WHERE accommodation_id = ? AND idempotency_key = ?",
                {
                    row,
                    _,
                    ->
                    BillingAdjustmentRequestsRecord(
                        PaymentIdempotency(key, row.getString("request_fingerprint")),
                        row.getString("folio_id"),
                    )
                },
                accommodationId,
                key,
            ).singleOrNull()

    override fun insert(
        accommodationId: String,
        request: BillingAdjustmentRequestsRecord,
    ) {
        jdbc.update(
            "INSERT INTO billing_adjustment_requests (accommodation_id, idempotency_key, request_fingerprint, folio_id) VALUES (?, ?, ?, ?)",
            accommodationId,
            request.idempotency.key,
            request.idempotency.fingerprint,
            request.folioId,
        )
    }
}
