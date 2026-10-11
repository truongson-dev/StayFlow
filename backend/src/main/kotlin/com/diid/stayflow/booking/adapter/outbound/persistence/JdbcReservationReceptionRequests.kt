package com.diid.stayflow.booking.adapter.outbound.persistence

import com.diid.stayflow.booking.application.port.outbound.ReservationReceptionRecord
import com.diid.stayflow.booking.application.port.outbound.ReservationReceptionRequests
import com.diid.stayflow.booking.domain.model.BookingActorRef
import org.springframework.jdbc.core.JdbcTemplate

class JdbcReservationReceptionRequests(
    private val jdbc: JdbcTemplate,
) : ReservationReceptionRequests {
    override fun find(
        accommodationId: String,
        actor: BookingActorRef,
        key: String,
    ): ReservationReceptionRecord? =
        jdbc
            .query(
                "SELECT request_fingerprint, reservation_id FROM reservation_reception_requests " +
                    "WHERE accommodation_id = ? AND actor_type = ? AND actor_id = ? AND idempotency_key = ?",
                { r, _ -> ReservationReceptionRecord(r.getString("request_fingerprint"), r.getString("reservation_id")) },
                accommodationId,
                actor.type,
                actor.id,
                key,
            ).singleOrNull()

    override fun insert(
        accommodationId: String,
        actor: BookingActorRef,
        key: String,
        record: ReservationReceptionRecord,
    ) {
        jdbc.update(
            "INSERT INTO reservation_reception_requests (accommodation_id, actor_type, actor_id, idempotency_key, " +
                "request_fingerprint, reservation_id) VALUES (?, ?, ?, ?, ?, ?)",
            accommodationId,
            actor.type,
            actor.id,
            key,
            record.fingerprint,
            record.reservationId,
        )
    }
}
