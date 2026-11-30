package com.diid.stayflow.pricing.adapter.outbound.persistence

import com.diid.stayflow.pricing.application.port.outbound.VoucherUsageFactsReader
import com.diid.stayflow.pricing.application.result.VoucherUsageFactResult
import org.springframework.jdbc.core.JdbcTemplate
import java.sql.Timestamp
import java.time.Instant

class JdbcVoucherUsageFactsReader(
    private val jdbc: JdbcTemplate,
) : VoucherUsageFactsReader {
    override fun usage(
        accommodationId: String,
        from: Instant,
        to: Instant,
    ): List<VoucherUsageFactResult> =
        jdbc.query(
            """
            SELECT v.id, v.code, v.type, count(r.id) AS redemptions, coalesce(sum(r.discount_amount), 0) AS discount
            FROM voucher_redemptions r
            JOIN vouchers v ON v.id = r.voucher_id AND v.accommodation_id = r.accommodation_id
            WHERE r.accommodation_id = ? AND r.redeemed_at >= ? AND r.redeemed_at < ?
            GROUP BY v.id, v.code, v.type
            ORDER BY v.code
            """.trimIndent(),
            { rs, _ ->
                VoucherUsageFactResult(
                    rs.getString("id"),
                    rs.getString("code"),
                    rs.getString("type"),
                    rs.getLong("redemptions"),
                    rs.getLong("discount"),
                )
            },
            accommodationId,
            Timestamp.from(from),
            Timestamp.from(to),
        )
}
