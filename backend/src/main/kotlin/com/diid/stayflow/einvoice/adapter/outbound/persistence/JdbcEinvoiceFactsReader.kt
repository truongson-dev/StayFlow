package com.diid.stayflow.einvoice.adapter.outbound.persistence

import com.diid.stayflow.einvoice.application.port.outbound.EinvoiceFactsReader
import com.diid.stayflow.einvoice.application.port.outbound.IssuedEinvoiceFact
import com.diid.stayflow.einvoice.application.port.outbound.PendingEinvoiceFact
import org.springframework.jdbc.core.JdbcTemplate
import java.sql.Timestamp
import java.time.Instant

class JdbcEinvoiceFactsReader(
    private val jdbc: JdbcTemplate,
) : EinvoiceFactsReader {
    override fun issued(
        accommodationId: String,
        from: Instant,
        to: Instant,
    ): List<IssuedEinvoiceFact> =
        jdbc.query(
            "SELECT id, issued_at, invoice_no, buyer_name, base_amount, vat_percent, vat_amount, total FROM einvoices " +
                "WHERE accommodation_id = ? AND status = 'ISSUED' AND issued_at >= ? AND issued_at < ? ORDER BY issued_at, id",
            { rs, _ ->
                IssuedEinvoiceFact(
                    rs.getString("id"),
                    rs.getTimestamp("issued_at").toInstant(),
                    rs.getString("invoice_no"),
                    rs.getString("buyer_name"),
                    rs.getLong("base_amount"),
                    rs.getInt("vat_percent"),
                    rs.getLong("vat_amount"),
                    rs.getLong("total"),
                )
            },
            accommodationId,
            Timestamp.from(from),
            Timestamp.from(to),
        )

    override fun pending(
        accommodationId: String,
        statuses: Set<String>,
        limit: Int,
        before: Instant?,
    ): List<PendingEinvoiceFact> {
        if (statuses.isEmpty()) return emptyList()
        return jdbc.query(
            "SELECT id, code, status, updated_at FROM einvoices WHERE ${pendingPredicate(statuses, before)} " +
                "ORDER BY updated_at, id LIMIT ?",
            { rs, _ ->
                PendingEinvoiceFact(
                    rs.getString("id"),
                    rs.getString("code"),
                    rs.getString("status"),
                    rs.getTimestamp("updated_at").toInstant(),
                )
            },
            accommodationId,
            *statuses.toTypedArray(),
            *listOfNotNull(before?.let(Timestamp::from)).toTypedArray(),
            limit,
        )
    }

    override fun countPending(
        accommodationId: String,
        statuses: Set<String>,
        before: Instant?,
    ): Long {
        if (statuses.isEmpty()) return 0
        return jdbc.queryForObject(
            "SELECT count(*) FROM einvoices WHERE ${pendingPredicate(statuses, before)}",
            Long::class.java,
            accommodationId,
            *statuses.toTypedArray(),
            *listOfNotNull(before?.let(Timestamp::from)).toTypedArray(),
        ) ?: 0
    }

    private fun pendingPredicate(
        statuses: Set<String>,
        before: Instant?,
    ): String =
        "accommodation_id = ? AND status IN (${statuses.joinToString(",") { "?" }})" +
            if (before == null) "" else " AND updated_at < ?"
}
