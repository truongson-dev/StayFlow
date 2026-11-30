package com.diid.stayflow.guest.adapter.outbound.persistence

import com.diid.stayflow.guest.application.port.outbound.StayGuestFactsReader
import com.diid.stayflow.guest.application.result.StayGuestFactResult
import org.springframework.jdbc.core.JdbcTemplate
import org.springframework.jdbc.core.RowMapper

/**
 * Plain reads inside the current transaction; the caller bounds the id count. Only declared stay guests (`role` set) whose
 * identity was not anonymised count: the profile row each guest also has carries no stay.
 */
class JdbcStayGuestFactsReader(
    private val jdbc: JdbcTemplate,
) : StayGuestFactsReader {
    /** Served by `guest_common_booking (booking_id)`. */
    override fun byBookings(
        accommodationId: String,
        bookingIds: Collection<String>,
    ): List<StayGuestFactResult> =
        if (bookingIds.isEmpty()) {
            emptyList()
        } else {
            jdbc.query("$SELECT AND booking_id = ANY (?)", ROW, accommodationId, bookingIds.toTypedArray())
        }

    /** Served by `guest_common_reservation (reservation_id)`; a booking's guests are read by [byBookings]. */
    override fun byReservations(
        accommodationId: String,
        reservationIds: Collection<String>,
    ): List<StayGuestFactResult> =
        if (reservationIds.isEmpty()) {
            emptyList()
        } else {
            jdbc.query("$SELECT AND booking_id IS NULL AND reservation_id = ANY (?)", ROW, accommodationId, reservationIds.toTypedArray())
        }

    private companion object {
        const val SELECT =
            "SELECT booking_id, reservation_id, age_group, gender, birth_year, nationality FROM guest_common " +
                "WHERE accommodation_id = ? AND role IS NOT NULL AND anonymised_at IS NULL"
        val ROW =
            RowMapper { rs, _ ->
                StayGuestFactResult(
                    rs.getString("booking_id"),
                    rs.getString("reservation_id"),
                    rs.getString("age_group"),
                    rs.getString("gender"),
                    rs.getInt("birth_year").takeUnless { rs.wasNull() },
                    rs.getString("nationality"),
                )
            }
    }
}
