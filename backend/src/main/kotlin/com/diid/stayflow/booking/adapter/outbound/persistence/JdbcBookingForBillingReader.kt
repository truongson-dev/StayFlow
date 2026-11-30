package com.diid.stayflow.booking.adapter.outbound.persistence

import com.diid.stayflow.booking.application.port.outbound.BookingForBillingReader
import com.diid.stayflow.booking.application.result.BookingForBillingResult
import org.springframework.jdbc.core.JdbcTemplate
import org.springframework.jdbc.core.RowMapper
import java.sql.ResultSet

/** Plain read inside the current transaction; no row lock, the caller locks what it writes. */
class JdbcBookingForBillingReader(
    private val jdbc: JdbcTemplate,
) : BookingForBillingReader {
    override fun find(
        accommodationId: String,
        bookingId: String,
    ): BookingForBillingResult? =
        jdbc.query("$SELECT WHERE b.accommodation_id = ? AND b.id = ?", ROW, accommodationId, bookingId).singleOrNull()

    override fun findByReservation(
        accommodationId: String,
        reservationId: String,
    ): BookingForBillingResult? =
        jdbc
            .query(
                "$SELECT JOIN reservations r ON r.booking_id = b.id AND r.accommodation_id = b.accommodation_id " +
                    "WHERE r.accommodation_id = ? AND r.id = ?",
                ROW,
                accommodationId,
                reservationId,
            ).singleOrNull()

    private companion object {
        const val SELECT =
            "SELECT b.id, b.accommodation_id, b.code, b.status, b.booker_guest_id, b.check_in_at, b.check_out_at, b.checked_in_at, " +
                "b.checked_out_at, b.cancelled_at, b.source FROM bookings b"

        val ROW =
            RowMapper { rs, _ ->
                BookingForBillingResult(
                    rs.getString("id"),
                    rs.getString("accommodation_id"),
                    rs.getString("code"),
                    rs.getString("status"),
                    rs.getString("booker_guest_id"),
                    rs.instant("check_in_at")!!,
                    rs.instant("check_out_at")!!,
                    rs.instant("checked_in_at"),
                    rs.instant("checked_out_at"),
                    rs.instant("cancelled_at"),
                    rs.getString("source"),
                )
            }

        fun ResultSet.instant(column: String) = getTimestamp(column)?.toInstant()
    }
}
