package com.diid.stayflow.booking.adapter.outbound.persistence

import com.diid.stayflow.booking.application.port.outbound.GuestBookingReferenceReader
import com.diid.stayflow.booking.application.port.outbound.GuestBookingReferenceRow
import org.springframework.jdbc.core.JdbcTemplate
import org.springframework.jdbc.core.PreparedStatementSetter
import org.springframework.jdbc.core.RowMapper

/** Plain read inside the current transaction; `bookings_booker` serves the booker lookup. */
class JdbcGuestBookingReferenceReader(
    private val jdbc: JdbcTemplate,
) : GuestBookingReferenceReader {
    override fun find(
        accommodationId: String,
        bookerGuestIds: Collection<String>,
        bookingIds: Collection<String>,
    ): List<GuestBookingReferenceRow> =
        jdbc.query(
            "SELECT id, booker_guest_id, status IN ($OPEN) AS open, check_out_at, " +
                "CASE WHEN status IN ($OPEN) THEN NULL ELSE COALESCE(checked_out_at, cancelled_at, no_show_at, updated_at) END " +
                "AS closed_at, CASE WHEN status = 'NO_SHOW' THEN no_show_at END AS no_show_at " +
                "FROM bookings WHERE accommodation_id = ? AND (booker_guest_id = ANY(?) OR id = ANY(?)) ORDER BY id",
            PreparedStatementSetter { statement ->
                statement.setString(1, accommodationId)
                statement.setArray(2, statement.connection.createArrayOf("text", bookerGuestIds.toTypedArray()))
                statement.setArray(3, statement.connection.createArrayOf("text", bookingIds.toTypedArray()))
            },
            ROW,
        )

    private companion object {
        const val OPEN = "'HOLD','CONFIRMED','CHECKED_IN'"

        val ROW =
            RowMapper { rs, _ ->
                GuestBookingReferenceRow(
                    rs.getString("id"),
                    rs.getString("booker_guest_id"),
                    rs.getBoolean("open"),
                    rs.getTimestamp("check_out_at").toInstant(),
                    rs.getTimestamp("closed_at")?.toInstant(),
                    rs.getTimestamp("no_show_at")?.toInstant(),
                )
            }
    }
}
