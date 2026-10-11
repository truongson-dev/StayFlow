package com.diid.stayflow.booking.adapter.outbound.persistence

import com.diid.stayflow.booking.application.port.outbound.BookingCreationRecord
import com.diid.stayflow.booking.application.port.outbound.BookingCreationRequests
import com.diid.stayflow.booking.domain.model.BookingActorRef
import org.springframework.jdbc.core.JdbcTemplate

class JdbcBookingCreationRequests(
    private val jdbc: JdbcTemplate,
) : BookingCreationRequests {
    override fun find(
        accommodationId: String,
        actor: BookingActorRef,
        key: String,
    ): BookingCreationRecord? =
        jdbc
            .query(
                "SELECT request_fingerprint, booking_id FROM booking_creation_requests WHERE accommodation_id = ? AND actor_type = ? AND actor_id = ? AND idempotency_key = ?",
                { rs, _ -> BookingCreationRecord(rs.getString("request_fingerprint"), rs.getString("booking_id")) },
                accommodationId,
                actor.type,
                actor.id,
                key,
            ).firstOrNull()

    override fun insert(
        accommodationId: String,
        actor: BookingActorRef,
        key: String,
        record: BookingCreationRecord,
    ) {
        jdbc.update(
            "INSERT INTO booking_creation_requests (accommodation_id, actor_type, actor_id, idempotency_key, request_fingerprint, booking_id) VALUES (?, ?, ?, ?, ?, ?)",
            accommodationId,
            actor.type,
            actor.id,
            key,
            record.fingerprint,
            record.bookingId,
        )
    }
}
