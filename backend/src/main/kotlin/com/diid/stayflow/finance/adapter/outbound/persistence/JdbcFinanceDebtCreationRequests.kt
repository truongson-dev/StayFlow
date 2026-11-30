package com.diid.stayflow.finance.adapter.outbound.persistence

import com.diid.stayflow.finance.application.port.outbound.FinanceDebtCreationRequests
import com.diid.stayflow.finance.application.port.outbound.FinanceDebtCreationRequestsRecord
import com.diid.stayflow.finance.domain.model.CashIdempotency
import org.springframework.jdbc.core.JdbcTemplate

class JdbcFinanceDebtCreationRequests(
    private val jdbc: JdbcTemplate,
) : FinanceDebtCreationRequests {
    override fun find(
        accommodationId: String,
        key: String,
    ): FinanceDebtCreationRequestsRecord? =
        jdbc
            .query(
                "SELECT request_fingerprint, debt_id FROM finance_debt_creation_requests WHERE accommodation_id = ? AND idempotency_key = ?",
                {
                    row,
                    _,
                    ->
                    FinanceDebtCreationRequestsRecord(CashIdempotency(key, row.getString("request_fingerprint")), row.getString("debt_id"))
                },
                accommodationId,
                key,
            ).singleOrNull()

    override fun insert(
        accommodationId: String,
        request: FinanceDebtCreationRequestsRecord,
    ) {
        jdbc.update(
            "INSERT INTO finance_debt_creation_requests (accommodation_id, idempotency_key, request_fingerprint, debt_id) VALUES (?, ?, ?, ?)",
            accommodationId,
            request.idempotency.key,
            request.idempotency.fingerprint,
            request.debtId,
        )
    }
}
