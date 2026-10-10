package com.diid.stayflow.booking.adapter.outbound.persistence

import com.diid.stayflow.booking.application.port.outbound.DeskArrivalRecord
import com.diid.stayflow.booking.application.port.outbound.ReservationReportingReader
import com.diid.stayflow.booking.application.port.outbound.ReservationReportingRecord
import com.diid.stayflow.booking.domain.model.BookingRoomStatus
import com.diid.stayflow.booking.domain.model.PricedDate
import com.diid.stayflow.booking.domain.model.RatePlan
import com.fasterxml.jackson.databind.ObjectMapper
import org.springframework.jdbc.core.JdbcTemplate
import org.springframework.jdbc.core.RowMapper
import java.sql.Timestamp
import java.time.Instant
import java.time.LocalDate

class JdbcReservationReportingReader(
    private val jdbc: JdbcTemplate,
) : ReservationReportingReader {
    override fun activity(
        accommodationId: String,
        from: Instant,
        until: Instant,
    ): List<ReservationReportingRecord> =
        jdbc.query(
            "$SELECT AND (checked_in_at < ? AND expires_at > ? OR checked_out_at >= ? AND checked_out_at < ? " +
                "OR EXISTS (SELECT 1 FROM jsonb_array_elements(priced_dates) p WHERE (p->>'date')::date >= ?::date " +
                "AND (p->>'date')::date <= ?::date)) ORDER BY checked_in_at, id",
            ROW,
            accommodationId,
            Timestamp.from(until),
            Timestamp.from(from),
            Timestamp.from(from),
            Timestamp.from(until),
            from
                .atOffset(java.time.ZoneOffset.UTC)
                .toLocalDate()
                .minusDays(1)
                .toString(),
            until
                .atOffset(java.time.ZoneOffset.UTC)
                .toLocalDate()
                .plusDays(1)
                .toString(),
        )

    override fun find(
        accommodationId: String,
        reservationIds: Set<String>,
    ): List<ReservationReportingRecord> =
        if (reservationIds.isEmpty()) {
            emptyList()
        } else {
            jdbc.query(
                "$SELECT AND id = ANY (?) ORDER BY id",
                ROW,
                accommodationId,
                reservationIds.toTypedArray(),
            )
        }

    override fun inHouseAt(
        accommodationId: String,
        at: Instant,
    ): List<ReservationReportingRecord> =
        jdbc.query(
            "$SELECT AND checked_in_at <= ? AND (checked_out_at IS NULL OR checked_out_at > ?) ORDER BY room_id, id",
            ROW,
            accommodationId,
            Timestamp.from(at),
            Timestamp.from(at),
        )

    /** Served by the partial index `reservations_desk_arrivals (accommodation_id, checked_in_at)`. */
    override fun deskArrivals(
        accommodationId: String,
        from: Instant,
        until: Instant,
    ): List<DeskArrivalRecord> =
        jdbc.query(
            "SELECT id, status, checked_in_at, expires_at, checked_out_at FROM reservations WHERE accommodation_id = ? " +
                "AND booking_id IS NULL AND stay_kind IN ('WALK_IN', 'EXTERNAL') AND status IN ('IN_HOUSE', 'CHECKED_OUT') " +
                "AND checked_in_at >= ? AND checked_in_at < ? ORDER BY checked_in_at, id",
            { rs, _ ->
                DeskArrivalRecord(
                    rs.getString("id"),
                    BookingRoomStatus.valueOf(rs.getString("status")),
                    rs.getTimestamp("checked_in_at").toInstant(),
                    rs.getTimestamp("expires_at").toInstant(),
                    rs.getTimestamp("checked_out_at")?.toInstant(),
                )
            },
            accommodationId,
            Timestamp.from(from),
            Timestamp.from(until),
        )

    private companion object {
        const val SELECT =
            "SELECT id, code, room_id, room_type_id, rate_plan, status, checked_in_at, expires_at, " +
                "checked_out_at, room_total, priced_dates FROM reservations WHERE accommodation_id = ? AND booking_id IS NULL " +
                "AND code IS NOT NULL AND rate_plan IS NOT NULL AND checked_in_at IS NOT NULL " +
                "AND status IN ('IN_HOUSE', 'CHECKED_OUT')"
        val JSON = ObjectMapper()
        val ROW =
            RowMapper { rs, _ ->
                ReservationReportingRecord(
                    rs.getString("id"),
                    rs.getString("code"),
                    rs.getString("room_id"),
                    rs.getString("room_type_id"),
                    RatePlan.valueOf(rs.getString("rate_plan")),
                    BookingRoomStatus.valueOf(rs.getString("status")),
                    rs.getTimestamp("checked_in_at").toInstant(),
                    rs.getTimestamp("expires_at").toInstant(),
                    rs.getTimestamp("checked_out_at")?.toInstant(),
                    rs.getLong("room_total"),
                    JSON.readTree(rs.getString("priced_dates")).map { date ->
                        PricedDate(
                            LocalDate.parse(date["date"].asText()),
                            date["amount"].asLong(),
                            date["roomId"]?.takeUnless { it.isNull }?.asText(),
                            date["roomTypeId"]?.takeUnless { it.isNull }?.asText(),
                        )
                    },
                )
            }
    }
}
