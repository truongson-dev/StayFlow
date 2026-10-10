package com.diid.stayflow.inventory.adapter.outbound.persistence

import com.diid.stayflow.inventory.application.port.outbound.ServiceAccountReadinessReader
import com.diid.stayflow.inventory.application.query.ServiceAccountReadinessQuery
import com.diid.stayflow.inventory.application.result.ServiceAccountReadinessResult
import com.diid.stayflow.inventory.domain.exception.invalidField
import org.springframework.jdbc.core.JdbcTemplate

class JdbcServiceAccountReadinessReader(
    private val jdbc: JdbcTemplate,
) : ServiceAccountReadinessReader {
    override fun read(query: ServiceAccountReadinessQuery): ServiceAccountReadinessResult {
        if (query.reservationIds.isEmpty() && query.bookingIds.isEmpty()) return ServiceAccountReadinessResult(emptyList(), 0)
        val effects =
            jdbc.query(
                "SELECT code, status, cash_collected_by, cash_payment_id, cash_amount FROM service_orders " +
                    "WHERE accommodation_id = ? AND (reservation_id = ANY (?) OR (reservation_id IS NULL AND booking_id = ANY (?))) " +
                    "AND (status IN ('NEW', 'PREPARING') OR (cash_collected_by IS NOT NULL AND cash_payment_id IS NULL)) " +
                    "ORDER BY created_at, code, id",
                { row, _ ->
                    Triple(
                        row.getString("code").takeIf { row.getString("status") in setOf("NEW", "PREPARING") },
                        row.getString("cash_collected_by") != null && row.getString("cash_payment_id") == null,
                        row.getLong("cash_amount"),
                    )
                },
                query.accommodationId,
                query.reservationIds.toTypedArray(),
                query.bookingIds.toTypedArray(),
            )
        val cash =
            try {
                effects.filter { it.second }.fold(0L) { amount, effect -> Math.addExact(amount, effect.third) }
            } catch (_: ArithmeticException) {
                invalidField("amount", "Pending service cash exceeds the supported amount")
            }
        return ServiceAccountReadinessResult(effects.mapNotNull { it.first }, cash)
    }
}
