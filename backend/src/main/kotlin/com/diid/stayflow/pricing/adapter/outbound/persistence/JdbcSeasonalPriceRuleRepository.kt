package com.diid.stayflow.pricing.adapter.outbound.persistence

import com.diid.stayflow.pricing.domain.model.SeasonalPriceRule
import com.diid.stayflow.pricing.domain.port.outbound.SeasonalPriceRuleRepository
import org.springframework.jdbc.core.JdbcTemplate
import org.springframework.jdbc.core.RowMapper
import java.sql.Date
import java.sql.Timestamp
import java.time.LocalDate

class JdbcSeasonalPriceRuleRepository(
    private val jdbc: JdbcTemplate,
) : SeasonalPriceRuleRepository {
    override fun page(
        accommodationId: String,
        active: Boolean?,
        offset: Int,
        limit: Int,
    ): List<SeasonalPriceRule> {
        val args = mutableListOf<Any>(accommodationId)
        val filter =
            active?.let {
                args.add(it)
                " AND is_active = ?"
            } ?: ""
        args.add(limit)
        args.add(offset)
        return jdbc.query(
            "$SELECT WHERE accommodation_id = ?$filter ORDER BY from_date, name, id LIMIT ? OFFSET ?",
            ROW,
            *args.toTypedArray(),
        )
    }

    override fun find(
        accommodationId: String,
        id: String,
        lock: Boolean,
    ): SeasonalPriceRule? =
        jdbc
            .query(
                "$SELECT WHERE accommodation_id = ? AND id = ?${if (lock) " FOR UPDATE" else ""}",
                ROW,
                accommodationId,
                id,
            ).singleOrNull()

    override fun activeOverlapping(
        accommodationId: String,
        from: LocalDate,
        to: LocalDate,
    ): List<SeasonalPriceRule> =
        jdbc.query(
            "$SELECT WHERE accommodation_id = ? AND is_active AND from_date <= ? AND to_date >= ? ORDER BY from_date, id",
            ROW,
            accommodationId,
            Date.valueOf(to),
            Date.valueOf(from),
        )

    override fun save(rule: SeasonalPriceRule) {
        jdbc.update(
            """
            INSERT INTO seasonal_price_rules
                (id, accommodation_id, name, room_type_id, from_date, to_date, delta_pct, is_active, created_at, updated_at)
            VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
            ON CONFLICT (id) DO UPDATE SET
                name = EXCLUDED.name,
                room_type_id = EXCLUDED.room_type_id,
                from_date = EXCLUDED.from_date,
                to_date = EXCLUDED.to_date,
                delta_pct = EXCLUDED.delta_pct,
                is_active = EXCLUDED.is_active,
                updated_at = EXCLUDED.updated_at
            WHERE seasonal_price_rules.accommodation_id = EXCLUDED.accommodation_id
            """.trimIndent(),
            rule.id,
            rule.accommodationId,
            rule.name,
            rule.roomTypeId,
            Date.valueOf(rule.fromDate),
            Date.valueOf(rule.toDate),
            rule.deltaPct,
            rule.isActive,
            Timestamp.from(rule.createdAt),
            Timestamp.from(rule.updatedAt),
        )
    }

    override fun delete(rule: SeasonalPriceRule) {
        jdbc.update("DELETE FROM seasonal_price_rules WHERE accommodation_id = ? AND id = ?", rule.accommodationId, rule.id)
    }

    private companion object {
        const val SELECT =
            "SELECT id, accommodation_id, name, room_type_id, from_date, to_date, delta_pct, is_active, created_at, updated_at " +
                "FROM seasonal_price_rules"

        val ROW =
            RowMapper { r, _ ->
                SeasonalPriceRule.rehydrate(
                    r.getString("id"),
                    r.getString("accommodation_id"),
                    r.getString("name"),
                    r.getString("room_type_id"),
                    r.getDate("from_date").toLocalDate(),
                    r.getDate("to_date").toLocalDate(),
                    r.getInt("delta_pct"),
                    r.getBoolean("is_active"),
                    r.getTimestamp("created_at").toInstant(),
                    r.getTimestamp("updated_at").toInstant(),
                )
            }
    }
}
