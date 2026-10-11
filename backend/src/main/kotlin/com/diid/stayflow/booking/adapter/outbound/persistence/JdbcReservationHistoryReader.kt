package com.diid.stayflow.booking.adapter.outbound.persistence

import com.diid.stayflow.booking.application.port.outbound.HistoricalReservationWindow
import com.diid.stayflow.booking.application.port.outbound.ReservationHistoryCoverage
import com.diid.stayflow.booking.application.port.outbound.ReservationHistoryReader
import com.diid.stayflow.booking.application.port.outbound.ReservationTimelineWindow
import com.diid.stayflow.booking.domain.model.BookingRoomStatus
import com.diid.stayflow.booking.domain.model.ReservationStayObservation
import com.diid.stayflow.booking.domain.model.reservationTimeline
import org.springframework.jdbc.core.JdbcTemplate
import java.sql.Timestamp
import java.time.Instant

/** Booking owns this durable read projection for both booked and standalone admissions. */
class JdbcReservationHistoryReader(
    private val jdbc: JdbcTemplate,
) : ReservationHistoryReader {
    override fun inHouseAt(
        accommodationId: String,
        at: Instant,
    ): List<HistoricalReservationWindow> =
        jdbc.query(
            """
            SELECT reservation_id, booking_id, code, room_id, checked_in_at, expires_at FROM (
                SELECT DISTINCT ON (reservation_id) reservation_id, booking_id, code, room_id,
                    COALESCE(checked_in_at, starts_at) AS checked_in_at, expires_at, checked_out_at,
                    checkout_finalized_at, status, source
                FROM reservation_stay_history
                WHERE accommodation_id = ? AND (effective_at <= ? OR source = 'MIGRATION_BASELINE')
                ORDER BY reservation_id, (effective_at <= ?) DESC,
                    CASE WHEN effective_at <= ? THEN effective_at END DESC, history_id DESC
            ) known
            WHERE source <> 'DELETED' AND status IN ('IN_HOUSE','CHECKED_OUT') AND room_id IS NOT NULL AND checked_in_at <= ?
                AND (checked_out_at IS NULL OR checked_out_at > ?)
                AND (checkout_finalized_at IS NULL OR checkout_finalized_at > ?)
            ORDER BY room_id, reservation_id
            """.trimIndent(),
            { row, _ ->
                HistoricalReservationWindow(
                    row.getString("reservation_id"),
                    row.getString("booking_id"),
                    row.getString("code"),
                    row.getString("room_id"),
                    row.getTimestamp("checked_in_at").toInstant(),
                    row.getTimestamp("expires_at").toInstant(),
                )
            },
            accommodationId,
            Timestamp.from(at),
            Timestamp.from(at),
            Timestamp.from(at),
            Timestamp.from(at),
            Timestamp.from(at),
            Timestamp.from(at),
        )

    override fun windows(
        accommodationId: String,
        from: Instant,
        until: Instant,
        now: Instant,
    ): List<ReservationTimelineWindow> = readWindows(accommodationId, null, from, until, now)

    override fun bookedWindows(
        accommodationId: String,
        reservationIds: Set<String>,
        from: Instant,
        until: Instant,
        now: Instant,
    ): List<ReservationTimelineWindow> =
        if (reservationIds.isEmpty()) emptyList() else readWindows(accommodationId, reservationIds, from, until, now)

    private fun readWindows(
        accommodationId: String,
        reservationIds: Set<String>?,
        from: Instant,
        until: Instant,
        now: Instant,
    ): List<ReservationTimelineWindow> {
        val provenance = if (reservationIds == null) "IS NULL" else "IS NOT NULL"
        val ids = if (reservationIds == null) "" else "AND reservation_id = ANY (?)"
        val arguments = mutableListOf<Any>(accommodationId)
        if (reservationIds != null) arguments.add(reservationIds.toTypedArray())
        val overlap =
            if (reservationIds == null) {
                arguments.addAll(listOf(Timestamp.from(until), Timestamp.from(now), Timestamp.from(from)))
                """
                AND COALESCE(checked_in_at,starts_at) < ?
                AND CASE WHEN source = 'DELETED' THEN effective_at
                    ELSE COALESCE(checked_out_at,checkout_finalized_at,GREATEST(expires_at,?)) END > ?
                """.trimIndent()
            } else {
                ""
            }
        arguments.add(accommodationId)
        val observations =
            jdbc.query(
                """
                WITH latest AS (
                    SELECT DISTINCT ON (reservation_id) * FROM reservation_stay_history
                    WHERE accommodation_id = ? $ids
                    ORDER BY reservation_id,effective_at DESC,history_id DESC
                ), candidates AS (
                    SELECT reservation_id FROM latest
                    WHERE booking_id $provenance AND code IS NOT NULL AND room_type_id IS NOT NULL
                        $overlap
                )
                SELECT h.* FROM reservation_stay_history h JOIN candidates c USING (reservation_id)
                WHERE h.accommodation_id = ? AND h.booking_id $provenance
                ORDER BY h.reservation_id,h.effective_at,h.history_id
                """.trimIndent(),
                { row, _ ->
                    row.getString("reservation_id") to
                        ReservationStayObservation(
                            row.getLong("history_id"),
                            row.getTimestamp("effective_at").toInstant(),
                            row.getString("source") == "MIGRATION_BASELINE",
                            row.getString("source") == "DELETED",
                            row.getString("code"),
                            row.getString("room_id"),
                            row.getString("room_type_id"),
                            (row.getTimestamp("checked_in_at") ?: row.getTimestamp("starts_at"))?.toInstant(),
                            row.getTimestamp("expires_at").toInstant(),
                            row.getTimestamp("checked_out_at")?.toInstant(),
                            row.getTimestamp("checkout_finalized_at")?.toInstant(),
                            BookingRoomStatus.valueOf(row.getString("status")),
                        )
                },
                *arguments.toTypedArray(),
            )
        return observations
            .groupBy({ it.first }, { it.second })
            .flatMap { (reservationId, history) ->
                val timeline = reservationTimeline(history, now)
                val knownFrom = timeline.firstOrNull()?.from
                timeline
                    .filter { span ->
                        val end = if (span.overdue) maxOf(span.until, now) else span.until
                        (reservationIds != null && span === timeline.first()) || (span.from.isBefore(until) && end.isAfter(from))
                    }.map { span ->
                        ReservationTimelineWindow(
                            reservationId,
                            span.code,
                            span.roomId,
                            span.roomTypeId,
                            span.status,
                            span.from,
                            span.until,
                            span.movedOut,
                            span.overdue,
                            span.historyComplete,
                            knownFrom,
                        )
                    }
            }.sortedWith(compareBy({ it.from }, { it.code }, { it.roomId }))
    }

    override fun coverageBetween(
        accommodationId: String,
        from: Instant,
        until: Instant,
    ): ReservationHistoryCoverage =
        if (!from.isBefore(until)) {
            ReservationHistoryCoverage(true, null)
        } else {
            jdbc.queryForObject(
                """
                SELECT COUNT(*) = 0 AS complete, MAX(effective_at) AS known_from
                FROM reservation_stay_history
                WHERE accommodation_id = ? AND source = 'MIGRATION_BASELINE' AND effective_at > ?
                    AND (COALESCE(checked_in_at, starts_at) IS NULL OR COALESCE(checked_in_at, starts_at) < ?)
                    AND (checked_out_at IS NULL OR checked_out_at > ?)
                    AND (checkout_finalized_at IS NULL OR checkout_finalized_at > ?)
                """.trimIndent(),
                { row, _ -> ReservationHistoryCoverage(row.getBoolean("complete"), row.getTimestamp("known_from")?.toInstant()) },
                accommodationId,
                Timestamp.from(from),
                Timestamp.from(until),
                Timestamp.from(from),
                Timestamp.from(from),
            )!!
        }

    override fun coverageAt(
        accommodationId: String,
        at: Instant,
    ): ReservationHistoryCoverage =
        jdbc.queryForObject(
            """
            SELECT COUNT(*) = 0 AS complete, MAX(effective_at) AS known_from
            FROM reservation_stay_history
            WHERE accommodation_id = ? AND source = 'MIGRATION_BASELINE' AND effective_at > ?
                AND (COALESCE(checked_in_at, starts_at) IS NULL OR COALESCE(checked_in_at, starts_at) <= ?)
                AND (checked_out_at IS NULL OR checked_out_at > ?)
                AND (checkout_finalized_at IS NULL OR checkout_finalized_at > ?)
            """.trimIndent(),
            { row, _ -> ReservationHistoryCoverage(row.getBoolean("complete"), row.getTimestamp("known_from")?.toInstant()) },
            accommodationId,
            Timestamp.from(at),
            Timestamp.from(at),
            Timestamp.from(at),
            Timestamp.from(at),
        )!!
}
