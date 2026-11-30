package com.diid.stayflow.pricing.adapter.outbound.persistence

import com.diid.stayflow.pricing.domain.model.RoomRatePrices
import com.diid.stayflow.pricing.domain.model.RoomTypeRate
import com.diid.stayflow.pricing.domain.port.outbound.RoomTypeRateRepository
import org.springframework.jdbc.core.JdbcTemplate
import org.springframework.jdbc.core.RowMapper
import java.sql.Timestamp

class JdbcRoomTypeRateRepository(
    private val jdbc: JdbcTemplate,
) : RoomTypeRateRepository {
    override fun list(accommodationId: String): List<RoomTypeRate> =
        jdbc.query("$SELECT WHERE accommodation_id = ? ORDER BY room_type_id", ROW, accommodationId)

    override fun find(
        accommodationId: String,
        roomTypeId: String,
        lock: Boolean,
    ): RoomTypeRate? =
        jdbc
            .query(
                "$SELECT WHERE accommodation_id = ? AND room_type_id = ?${if (lock) " FOR UPDATE" else ""}",
                ROW,
                accommodationId,
                roomTypeId,
            ).singleOrNull()

    override fun save(rate: RoomTypeRate) {
        jdbc.update(
            """
            INSERT INTO room_type_rates
                (id, accommodation_id, room_type_id, price_day, price_first_hour, price_extra_hour, price_overnight, created_at, updated_at)
            VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
            ON CONFLICT (id) DO UPDATE SET
                price_day = EXCLUDED.price_day,
                price_first_hour = EXCLUDED.price_first_hour,
                price_extra_hour = EXCLUDED.price_extra_hour,
                price_overnight = EXCLUDED.price_overnight,
                updated_at = EXCLUDED.updated_at
            WHERE room_type_rates.accommodation_id = EXCLUDED.accommodation_id
            """.trimIndent(),
            rate.id,
            rate.accommodationId,
            rate.roomTypeId,
            rate.prices.priceDay,
            rate.prices.priceFirstHour,
            rate.prices.priceExtraHour,
            rate.prices.priceOvernight,
            Timestamp.from(rate.createdAt),
            Timestamp.from(rate.updatedAt),
        )
    }

    private companion object {
        const val SELECT =
            "SELECT id, accommodation_id, room_type_id, price_day, price_first_hour, price_extra_hour, price_overnight, " +
                "created_at, updated_at FROM room_type_rates"

        val ROW =
            RowMapper { r, _ ->
                RoomTypeRate.rehydrate(
                    r.getString("id"),
                    r.getString("accommodation_id"),
                    r.getString("room_type_id"),
                    RoomRatePrices(
                        r.getLong("price_day"),
                        r.getLong("price_first_hour"),
                        r.getLong("price_extra_hour"),
                        r.getLong("price_overnight"),
                    ),
                    r.getTimestamp("created_at").toInstant(),
                    r.getTimestamp("updated_at").toInstant(),
                )
            }
    }
}
