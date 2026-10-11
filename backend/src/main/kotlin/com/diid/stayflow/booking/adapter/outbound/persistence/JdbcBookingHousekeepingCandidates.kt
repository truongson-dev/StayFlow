package com.diid.stayflow.booking.adapter.outbound.persistence

import com.diid.stayflow.booking.application.port.outbound.BookingHousekeepingCandidates
import com.diid.stayflow.booking.domain.model.BookingJobCandidate
import com.diid.stayflow.booking.domain.model.BookingJobCursor
import org.springframework.jdbc.core.JdbcTemplate
import java.sql.Timestamp
import java.time.Instant

class JdbcBookingHousekeepingCandidates(
    private val jdbc: JdbcTemplate,
) : BookingHousekeepingCandidates {
    override fun scan(
        now: Instant,
        after: BookingJobCursor?,
        limit: Int,
    ): List<BookingJobCandidate> {
        val args = mutableListOf<Any>(Timestamp.from(now))
        val cursor =
            after
                ?.let {
                    args += Timestamp.from(it.at)
                    args += it.id
                    " AND (b.check_in_at,b.id) > (?,?)"
                }.orEmpty()
        args += limit.coerceIn(1, 100)
        return jdbc.query(
            "SELECT b.id,b.accommodation_id,b.check_in_at FROM bookings b " +
                "WHERE b.status='CHECKED_IN' AND b.check_out_at > ? " +
                "AND EXISTS (SELECT 1 FROM reservations r WHERE r.booking_id=b.id " +
                "AND r.accommodation_id=b.accommodation_id AND r.status='IN_HOUSE')" + cursor +
                " ORDER BY b.check_in_at,b.id LIMIT ?",
            {
                rs,
                _,
                ->
                BookingJobCandidate(rs.getString("id"), rs.getString("accommodation_id"), rs.getTimestamp("check_in_at").toInstant())
            },
            *args.toTypedArray(),
        )
    }
}
