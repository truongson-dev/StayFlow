package com.diid.stayflow.booking.adapter.outbound.persistence

import com.diid.stayflow.booking.application.port.outbound.ProcessSubjectReader
import com.diid.stayflow.booking.application.query.ProcessSubjectKind
import com.diid.stayflow.booking.application.query.ProcessSubjectQuery
import org.springframework.jdbc.core.JdbcTemplate

/** Plain read inside the current transaction; the legacy BOOKING_ROOM subject follows a stay, including one without a booking. */
class JdbcProcessSubjectReader(
    private val jdbc: JdbcTemplate,
) : ProcessSubjectReader {
    override fun exists(query: ProcessSubjectQuery): Boolean {
        val sql =
            when (query.kind) {
                ProcessSubjectKind.BOOKING -> {
                    "SELECT 1 FROM bookings b WHERE b.accommodation_id = ? AND b.id = ?" +
                        if (query.stayId == null) {
                            ""
                        } else {
                            " AND EXISTS (SELECT 1 FROM reservations r WHERE r.accommodation_id = b.accommodation_id " +
                                "AND r.booking_id = b.id AND r.id = ?)"
                        }
                }

                ProcessSubjectKind.BOOKING_ROOM -> {
                    "SELECT 1 FROM reservations WHERE accommodation_id = ? AND id = ?" +
                        if (query.stayId == null) "" else " AND id = ?"
                }

                ProcessSubjectKind.RESERVATION -> {
                    "SELECT 1 FROM reservations WHERE accommodation_id = ? AND id = ?" + if (query.stayId == null) "" else " AND id = ?"
                }
            }
        val arguments = listOfNotNull(query.accommodationId, query.id, query.stayId)
        return jdbc.queryForList(sql, Int::class.java, *arguments.toTypedArray()).isNotEmpty()
    }
}
