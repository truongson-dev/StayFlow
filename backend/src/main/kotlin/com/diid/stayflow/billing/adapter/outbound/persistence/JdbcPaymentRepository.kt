package com.diid.stayflow.billing.adapter.outbound.persistence

import com.diid.stayflow.billing.domain.model.BillingActorRef
import com.diid.stayflow.billing.domain.model.Payment
import com.diid.stayflow.billing.domain.model.PaymentIdempotency
import com.diid.stayflow.billing.domain.model.PaymentIdempotencySource
import com.diid.stayflow.billing.domain.model.PaymentKind
import com.diid.stayflow.billing.domain.model.PaymentMethod
import com.diid.stayflow.billing.domain.port.outbound.PaymentRepository
import org.springframework.jdbc.core.JdbcTemplate
import org.springframework.jdbc.core.RowMapper
import java.sql.Timestamp

class JdbcPaymentRepository(
    private val jdbc: JdbcTemplate,
) : PaymentRepository {
    override fun forFolios(
        accommodationId: String,
        folioIds: Set<String>,
    ): List<Payment> {
        if (folioIds.isEmpty()) return emptyList()
        return jdbc.query(
            "$SELECT WHERE accommodation_id = ? AND folio_id IN (${folioIds.joinToString { "?" }})",
            ROW,
            accommodationId,
            *folioIds.toTypedArray(),
        )
    }

    override fun findByKey(
        accommodationId: String,
        key: String,
        source: PaymentIdempotencySource,
    ): Payment? =
        jdbc
            .query(
                "$SELECT WHERE accommodation_id = ? AND idempotency_key = ? AND idempotency_source = ?",
                ROW,
                accommodationId,
                key,
                source.name,
            ).singleOrNull()

    override fun list(
        accommodationId: String,
        folioId: String,
    ): List<Payment> = jdbc.query("$SELECT WHERE accommodation_id = ? AND folio_id = ? ORDER BY paid_at, id", ROW, accommodationId, folioId)

    override fun byIds(
        accommodationId: String,
        paymentIds: Set<String>,
    ): List<Payment> {
        if (paymentIds.isEmpty()) return emptyList()
        return jdbc.query("$SELECT WHERE accommodation_id = ? AND id = ANY (?)", ROW, accommodationId, paymentIds.toTypedArray())
    }

    override fun insert(payment: Payment) {
        jdbc.update(
            """
            INSERT INTO payments
                (id, accommodation_id, folio_id, kind, method, amount, idempotency_key, request_fingerprint, reference, note,
                 cash_entry_id, cash_shift_id, debt_id, received_by_actor_type, received_by_actor_id, paid_at, created_at, updated_at, source_payment_id, idempotency_source, reservation_id)
            VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
            """.trimIndent(),
            payment.id,
            payment.accommodationId,
            payment.folioId,
            payment.kind.name,
            payment.method.name,
            payment.amount,
            payment.idempotency.key,
            payment.idempotency.fingerprint,
            payment.reference,
            payment.note,
            payment.cashEntryId,
            payment.cashShiftId,
            payment.debtId,
            payment.receivedBy.type,
            payment.receivedBy.id,
            Timestamp.from(payment.paidAt),
            Timestamp.from(payment.createdAt),
            Timestamp.from(payment.updatedAt),
            payment.sourcePaymentId,
            payment.idempotency.source.name,
            payment.reservationId,
        )
    }

    private companion object {
        const val SELECT =
            "SELECT id, accommodation_id, folio_id, kind, method, amount, idempotency_key, request_fingerprint, reference, note, " +
                "cash_entry_id, cash_shift_id, debt_id, received_by_actor_type, received_by_actor_id, paid_at, created_at, updated_at, source_payment_id, idempotency_source, reservation_id FROM payments"

        val ROW =
            RowMapper { r, _ ->
                Payment(
                    r.getString("id"),
                    r.getString("accommodation_id"),
                    r.getString("folio_id"),
                    PaymentKind.valueOf(r.getString("kind")),
                    PaymentMethod.valueOf(r.getString("method")),
                    r.getLong("amount"),
                    PaymentIdempotency(
                        r.getString("idempotency_key"),
                        r.getString("request_fingerprint"),
                        PaymentIdempotencySource.valueOf(r.getString("idempotency_source")),
                    ),
                    r.getString("reference"),
                    r.getString("note"),
                    r.getString("cash_entry_id"),
                    r.getString("cash_shift_id"),
                    r.getString("debt_id"),
                    BillingActorRef(r.getString("received_by_actor_type"), r.getString("received_by_actor_id")),
                    r.getTimestamp("paid_at").toInstant(),
                    r.getTimestamp("created_at").toInstant(),
                    r.getTimestamp("updated_at").toInstant(),
                    r.getString("source_payment_id"),
                    r.getString("reservation_id"),
                )
            }
    }
}
