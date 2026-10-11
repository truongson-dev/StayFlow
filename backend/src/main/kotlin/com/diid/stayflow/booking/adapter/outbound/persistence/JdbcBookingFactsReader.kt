package com.diid.stayflow.booking.adapter.outbound.persistence

import com.diid.stayflow.booking.application.port.outbound.BookingFactRecord
import com.diid.stayflow.booking.application.port.outbound.BookingFactsReader
import com.diid.stayflow.booking.domain.model.BookingRoomStatus
import com.diid.stayflow.booking.domain.model.BookingStayObservation
import com.diid.stayflow.booking.domain.model.RatePlan
import com.fasterxml.jackson.databind.ObjectMapper
import org.springframework.jdbc.core.JdbcTemplate
import org.springframework.jdbc.core.RowMapper
import java.sql.Timestamp
import java.time.Instant
import java.time.LocalDate

/** Plain read inside the current transaction; the caller bounds the id count. */
class JdbcBookingFactsReader(
    private val jdbc: JdbcTemplate,
) : BookingFactsReader {
    override fun find(
        accommodationId: String,
        bookingIds: Collection<String>,
    ): List<BookingFactRecord> {
        if (bookingIds.isEmpty()) return emptyList()
        return jdbc.query(
            "$SELECT WHERE accommodation_id = ? AND id IN (${bookingIds.joinToString(",") { "?" }}) ORDER BY check_in_at, id",
            ROW,
            accommodationId,
            *bookingIds.toTypedArray(),
        )
    }

    /** Served by `bookings_status_window (accommodation_id, status, check_in_at)`: five statuses, one range each. */
    override fun arriving(
        accommodationId: String,
        from: Instant,
        until: Instant,
    ): List<BookingFactRecord> =
        jdbc.query(
            "$SELECT WHERE accommodation_id = ? AND status IN ('CONFIRMED', 'CHECKED_IN', 'CHECKED_OUT', 'CANCELLED', 'NO_SHOW') " +
                "AND check_in_at >= ? AND check_in_at < ? ORDER BY check_in_at, id",
            ROW,
            accommodationId,
            Timestamp.from(from),
            Timestamp.from(until),
        )

    override fun admissions(
        accommodationId: String,
        bookingIds: Collection<String>,
    ): Map<String, List<BookingStayObservation>> {
        if (bookingIds.isEmpty()) return emptyMap()
        return jdbc
            .query(
                "SELECT booking_id,status,checked_in_at,expires_at,checked_out_at,rate_plan,priced_dates FROM reservations " +
                    "WHERE accommodation_id = ? AND booking_id = ANY (?) AND rate_plan IS NOT NULL ORDER BY booking_id,id",
                { row, _ ->
                    row.getString("booking_id") to
                        BookingStayObservation(
                            BookingRoomStatus.valueOf(row.getString("status")),
                            row.getTimestamp("checked_in_at")?.toInstant(),
                            row.getTimestamp("expires_at")?.toInstant(),
                            row.getTimestamp("checked_out_at")?.toInstant(),
                            RatePlan.valueOf(row.getString("rate_plan")),
                            JSON.readTree(row.getString("priced_dates")).map {
                                LocalDate.parse(it["date"].asText())
                            },
                        )
                },
                accommodationId,
                bookingIds.toTypedArray(),
            ).groupBy({ it.first }, { it.second })
    }

    private companion object {
        const val SELECT =
            "SELECT id, code, status, source, booker_guest_id, check_in_at, check_out_at, created_at, " +
                "COALESCE((SELECT max(jsonb_array_length(r.priced_dates)) FROM reservations r " +
                "WHERE r.booking_id = bookings.id AND r.rate_plan <> 'HOUR'), 0) AS priced_nights FROM bookings"
        val JSON = ObjectMapper()
        val ROW =
            RowMapper { rs, _ ->
                BookingFactRecord(
                    rs.getString("id"),
                    rs.getString("code"),
                    rs.getString("status"),
                    rs.getString("source"),
                    rs.getString("booker_guest_id"),
                    rs.getTimestamp("check_in_at").toInstant(),
                    rs.getTimestamp("check_out_at").toInstant(),
                    rs.getTimestamp("created_at").toInstant(),
                    rs.getInt("priced_nights"),
                )
            }
    }
}
