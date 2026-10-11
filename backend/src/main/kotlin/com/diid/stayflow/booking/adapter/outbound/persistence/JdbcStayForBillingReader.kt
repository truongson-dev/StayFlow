package com.diid.stayflow.booking.adapter.outbound.persistence

import com.diid.stayflow.booking.application.port.outbound.StayForBillingReader
import com.diid.stayflow.booking.application.port.outbound.StaysForBillingReader
import com.diid.stayflow.booking.application.result.StayForBillingResult
import org.springframework.jdbc.core.JdbcTemplate

class JdbcStayForBillingReader(
    private val jdbc: JdbcTemplate,
) : StayForBillingReader,
    StaysForBillingReader {
    override fun read(
        accommodationId: String,
        reservationIds: Set<String>,
    ): List<StayForBillingResult> {
        if (reservationIds.isEmpty()) return emptyList()
        return jdbc.query(
            "SELECT r.id, r.booking_id, r.code, r.status, COALESCE(b.source, 'WALKIN') AS source FROM reservations r " +
                "LEFT JOIN bookings b ON b.id = r.booking_id AND b.accommodation_id = r.accommodation_id " +
                "WHERE r.accommodation_id = ? AND r.id IN (${reservationIds.joinToString { "?" }})",
            {
                r,
                _,
                ->
                StayForBillingResult(
                    r.getString("id"),
                    r.getString("booking_id"),
                    r.getString("code"),
                    r.getString("status"),
                    r.getString("source"),
                )
            },
            accommodationId,
            *reservationIds.toTypedArray(),
        )
    }

    override fun find(
        accommodationId: String,
        reservationId: String,
    ): StayForBillingResult? =
        jdbc
            .query(
                "SELECT r.id, r.booking_id, r.code, r.status, COALESCE(b.source, 'WALKIN') AS source FROM reservations r " +
                    "LEFT JOIN bookings b ON b.id = r.booking_id AND b.accommodation_id = r.accommodation_id " +
                    "WHERE r.accommodation_id = ? AND r.id = ?",
                { r, _ ->
                    StayForBillingResult(
                        r.getString("id"),
                        r.getString("booking_id"),
                        r.getString("code"),
                        r.getString("status"),
                        r.getString("source"),
                    )
                },
                accommodationId,
                reservationId,
            ).singleOrNull()
}
