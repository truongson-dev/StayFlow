package com.diid.stayflow.booking.adapter.outbound.persistence

import com.diid.stayflow.booking.domain.model.AdmittedStay
import com.diid.stayflow.booking.domain.model.BookingRoomStatus
import com.diid.stayflow.booking.domain.model.ExternalStay
import com.diid.stayflow.booking.domain.model.ManagedReservation
import com.diid.stayflow.booking.domain.model.PricedDate
import com.diid.stayflow.booking.domain.model.RatePlan
import com.diid.stayflow.booking.domain.model.StayKind
import com.diid.stayflow.booking.domain.model.StayWindow
import com.diid.stayflow.booking.domain.port.outbound.ManagedReservationRepository
import com.fasterxml.jackson.databind.ObjectMapper
import org.springframework.jdbc.core.JdbcTemplate
import org.springframework.jdbc.core.RowMapper
import java.sql.Timestamp
import java.time.Instant
import java.time.LocalDate

class JdbcManagedReservationRepository(
    private val jdbc: JdbcTemplate,
) : ManagedReservationRepository {
    override fun overdueWindows(
        accommodationId: String,
        roomIds: Set<String>,
        now: Instant,
    ): List<StayWindow> =
        jdbc.query(
            "SELECT id, room_id, starts_at, expires_at FROM reservations WHERE accommodation_id = ? AND booking_id IS NULL " +
                "AND code IS NOT NULL AND stay_kind IN ('WALK_IN', 'EXTERNAL') AND status = 'IN_HOUSE' " +
                "AND expires_at <= ? " +
                "${if (roomIds.isEmpty()) "" else "AND room_id = ANY (?)"}",
            { r, _ ->
                StayWindow(
                    r.getString("id"),
                    r.getString("room_id"),
                    r.getTimestamp("starts_at")?.toInstant(),
                    r.getTimestamp("expires_at").toInstant(),
                )
            },
            *listOfNotNull<Any>(
                accommodationId,
                Timestamp.from(now),
                roomIds.toTypedArray().takeIf { roomIds.isNotEmpty() },
            ).toTypedArray(),
        )

    override fun findStay(
        accommodationId: String,
        reservationId: String,
        lock: Boolean,
    ): AdmittedStay? =
        jdbc
            .query(
                "$SELECT WHERE accommodation_id = ? AND id = ? AND $ADMITTED${if (lock) " FOR UPDATE" else ""}",
                STAY,
                accommodationId,
                reservationId,
            ).singleOrNull()

    override fun list(
        accommodationId: String,
        inHouse: Boolean,
        offset: Int,
        limit: Int,
        checkoutPending: Boolean,
    ): List<AdmittedStay> =
        jdbc.query(
            "$SELECT WHERE accommodation_id = ? AND $ADMITTED AND status = ? " +
                (
                    if (checkoutPending) {
                        "AND status = 'IN_HOUSE' AND (EXISTS (SELECT 1 FROM reservation_checkout_intents i " +
                            "WHERE i.accommodation_id = reservations.accommodation_id " +
                            "AND i.reservation_id = reservations.id AND i.finalized_at IS NULL AND i.cancelled_at IS NULL) " +
                            "OR (checkout_requested_at IS NOT NULL AND booking_id IS NOT NULL " +
                            "AND NOT EXISTS (SELECT 1 FROM reservation_checkout_intents i " +
                            "WHERE i.accommodation_id = reservations.accommodation_id AND i.reservation_id = reservations.id " +
                            "AND i.requested_at >= reservations.checkout_requested_at) " +
                            "AND NOT EXISTS (SELECT 1 FROM booking_checkouts c " +
                            "WHERE c.accommodation_id = reservations.accommodation_id AND c.booking_id = reservations.booking_id))) " +
                            "ORDER BY GREATEST((SELECT i.requested_at FROM reservation_checkout_intents i " +
                            "WHERE i.accommodation_id = reservations.accommodation_id AND i.reservation_id = reservations.id), " +
                            "checkout_requested_at), id "
                    } else {
                        "ORDER BY expires_at, id "
                    }
                ) + "OFFSET ? LIMIT ?",
            STAY,
            accommodationId,
            if (inHouse) "IN_HOUSE" else "CHECKED_OUT",
            offset,
            limit,
        )

    override fun pricedInHouse(accommodationId: String): List<ManagedReservation> =
        jdbc.query(
            "$SELECT WHERE accommodation_id = ? AND $ADMITTED AND stay_kind IN ('BOOKING', 'WALK_IN') AND status = 'IN_HOUSE' " +
                "ORDER BY room_id, id",
            ROW,
            accommodationId,
        )

    override fun codes(
        accommodationId: String,
        reservationIds: Collection<String>,
    ): Map<String, String> {
        val ids = reservationIds.toSet()
        if (ids.isEmpty()) return emptyMap()
        return jdbc
            .query(
                "SELECT id, code FROM reservations WHERE accommodation_id = ? AND $ADMITTED AND id IN (${ids.joinToString(", ") { "?" }})",
                { r, _ -> r.getString("id") to r.getString("code") },
                accommodationId,
                *ids.toTypedArray(),
            ).toMap()
    }

    override fun update(reservation: ManagedReservation) {
        val dates =
            JSON.writeValueAsString(
                reservation.pricedDates.map { date ->
                    mapOf("date" to date.date.toString(), "amount" to date.amount, "roomId" to date.roomId, "roomTypeId" to date.roomTypeId)
                },
            )
        jdbc.update(
            "UPDATE reservations SET room_type_id = ?, room_id = ?, rate_plan = ?, status = ?, checked_in_at = ?, " +
                "checked_out_at = ?, base_amount = ?, room_total = ?, priced_dates = CAST(? AS jsonb), updated_at = ? " +
                "WHERE accommodation_id = ? AND id = ?",
            reservation.roomTypeId,
            reservation.roomId,
            reservation.ratePlan.name,
            reservation.status.name,
            Timestamp.from(reservation.checkedInAt),
            reservation.checkedOutAt?.let(Timestamp::from),
            reservation.baseAmount,
            reservation.roomTotal,
            dates,
            Timestamp.from(reservation.updatedAt),
            reservation.accommodationId,
            reservation.id,
        )
    }

    override fun admit(stay: ExternalStay) {
        val admitted =
            jdbc.update(
                "UPDATE reservations SET room_type_id = ?, checked_in_at = ?, updated_at = ? " +
                    "WHERE accommodation_id = ? AND id = ? AND stay_kind = 'EXTERNAL' AND checked_in_at IS NULL",
                stay.roomTypeId,
                Timestamp.from(stay.checkedInAt),
                Timestamp.from(stay.checkedInAt),
                stay.accommodationId,
                stay.id,
            )
        check(admitted == 1) { "The external stay ${stay.id} was registered in this transaction and is admitted once" }
    }

    private companion object {
        /** A stay checked in to a room: a Guest QR stay never is, nor is a booking's room before its arrival. */
        const val ADMITTED = "code IS NOT NULL AND checked_in_at IS NOT NULL AND stay_kind <> 'GUEST_QR'"
        val JSON = ObjectMapper()
        const val SELECT =
            "SELECT id, accommodation_id, booking_id, room_id, room_type_id, stay_kind, rate_plan, status, checked_in_at, " +
                "checked_out_at, base_amount, room_total, priced_dates, updated_at, code, expires_at FROM reservations"
        val STAY =
            RowMapper<AdmittedStay> { r, n ->
                when (StayKind.valueOf(r.getString("stay_kind"))) {
                    StayKind.EXTERNAL -> {
                        ExternalStay(
                            r.getString("id"),
                            r.getString("accommodation_id"),
                            r.getString("room_id"),
                            r.getString("room_type_id"),
                            BookingRoomStatus.valueOf(r.getString("status")),
                            r.getTimestamp("checked_in_at").toInstant(),
                            r.getTimestamp("checked_out_at")?.toInstant(),
                            r.getString("code"),
                            r.getTimestamp("expires_at").toInstant(),
                        )
                    }

                    StayKind.BOOKING, StayKind.WALK_IN -> {
                        ROW.mapRow(r, n)
                    }

                    StayKind.GUEST_QR -> {
                        error("A Guest QR stay is never admitted")
                    }
                }
            }
        val ROW =
            RowMapper { r, _ ->
                ManagedReservation(
                    r.getString("id"),
                    r.getString("accommodation_id"),
                    r.getString("booking_id"),
                    r.getString("room_id"),
                    r.getString("room_type_id"),
                    RatePlan.valueOf(r.getString("rate_plan")),
                    BookingRoomStatus.valueOf(r.getString("status")),
                    r.getTimestamp("checked_in_at").toInstant(),
                    r.getTimestamp("checked_out_at")?.toInstant(),
                    r.getLong("base_amount"),
                    r.getLong("room_total"),
                    JSON.readTree(r.getString("priced_dates")).map { date ->
                        PricedDate(
                            LocalDate.parse(date["date"].asText()),
                            date["amount"].asLong(),
                            date["roomId"]?.takeUnless { it.isNull }?.asText(),
                            date["roomTypeId"]?.takeUnless { it.isNull }?.asText(),
                        )
                    },
                    r.getTimestamp("updated_at").toInstant(),
                    r.getString("code"),
                    r.getTimestamp("expires_at").toInstant(),
                )
            }
    }
}
