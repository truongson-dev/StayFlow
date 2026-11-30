package com.diid.stayflow.finance.adapter.outbound.persistence

import com.diid.stayflow.finance.application.port.outbound.ReceivableRefundLedger
import com.diid.stayflow.finance.application.port.outbound.ReceivableRefundRecord
import org.springframework.jdbc.core.JdbcTemplate
import java.sql.Timestamp

class JdbcReceivableRefundLedger(
    private val jdbc: JdbcTemplate,
) : ReceivableRefundLedger {
    override fun insert(record: ReceivableRefundRecord) {
        jdbc.update(
            "INSERT INTO debt_refunds (id, accommodation_id, debt_id, billing_payment_id, amount, method, cash_entry_id, created_at) " +
                "VALUES (?, ?, ?, ?, ?, ?, ?, ?)",
            record.id,
            record.accommodationId,
            record.debtId,
            record.billingPaymentId,
            record.amount,
            record.method,
            record.cashEntryId,
            Timestamp.from(record.createdAt),
        )
    }
}
