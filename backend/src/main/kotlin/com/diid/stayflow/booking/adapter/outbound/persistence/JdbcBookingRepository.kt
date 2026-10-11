package com.diid.stayflow.booking.adapter.outbound.persistence

import com.diid.stayflow.booking.domain.model.AgeGroup
import com.diid.stayflow.booking.domain.model.Booking
import com.diid.stayflow.booking.domain.model.BookingActorRef
import com.diid.stayflow.booking.domain.model.BookingAttentionClaim
import com.diid.stayflow.booking.domain.model.BookingCheckout
import com.diid.stayflow.booking.domain.model.BookingHistoryAction
import com.diid.stayflow.booking.domain.model.BookingHistoryEntry
import com.diid.stayflow.booking.domain.model.BookingJobCandidate
import com.diid.stayflow.booking.domain.model.BookingJobCursor
import com.diid.stayflow.booking.domain.model.BookingOccupant
import com.diid.stayflow.booking.domain.model.BookingPage
import com.diid.stayflow.booking.domain.model.BookingRoom
import com.diid.stayflow.booking.domain.model.BookingRoomStatus
import com.diid.stayflow.booking.domain.model.BookingSearch
import com.diid.stayflow.booking.domain.model.BookingSource
import com.diid.stayflow.booking.domain.model.BookingStatus
import com.diid.stayflow.booking.domain.model.CheckoutTrigger
import com.diid.stayflow.booking.domain.model.PricedDate
import com.diid.stayflow.booking.domain.model.RatePlan
import com.diid.stayflow.booking.domain.model.ReleasedStay
import com.diid.stayflow.booking.domain.model.RoomClaim
import com.diid.stayflow.booking.domain.model.RoomMove
import com.diid.stayflow.booking.domain.model.RoomTypeClaim
import com.diid.stayflow.booking.domain.model.UnassignedBookingRoom
import com.diid.stayflow.booking.domain.model.UnassignedBookingRooms
import com.diid.stayflow.booking.domain.port.outbound.BookingRepository
import com.fasterxml.jackson.databind.ObjectMapper
import org.springframework.jdbc.core.JdbcTemplate
import org.springframework.jdbc.core.RowMapper
import java.sql.PreparedStatement
import java.sql.ResultSet
import java.sql.Timestamp
import java.time.Instant
import java.time.LocalDate

/** Plain SQL over `bookings`, `reservations` and `booking_history`; every query is scoped. */
class JdbcBookingRepository(
    private val jdbc: JdbcTemplate,
) : BookingRepository {
    override fun find(
        accommodationId: String,
        id: String,
        lock: Boolean,
    ): Booking? =
        jdbc
            .query(
                "$SELECT_BOOKING WHERE b.accommodation_id = ? AND b.id = ?${if (lock) " FOR UPDATE" else ""}",
                BOOKING,
                accommodationId,
                id,
            ).singleOrNull()

    override fun insert(booking: Booking) {
        jdbc.update(
            """
            INSERT INTO bookings (id, accommodation_id, code, booker_guest_id, source, status, check_in_at, check_out_at,
                voucher_code, hold_expires_at, note, cancel_reason, confirmed_at, checked_in_at, checked_out_at, cancelled_at,
                no_show_at, created_by_actor_type, created_by_actor_id, version, created_at, updated_at, booking_for_other, staying_guest_id,
                folio_locked_at)
            VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
            """.trimIndent(),
            booking.id,
            booking.accommodationId,
            booking.code,
            booking.bookerGuestId,
            booking.source.name,
            booking.status.name,
            ts(booking.checkInAt),
            ts(booking.checkOutAt),
            booking.voucherCode,
            ts(booking.holdExpiresAt),
            booking.note,
            booking.cancelReason,
            ts(booking.confirmedAt),
            ts(booking.checkedInAt),
            ts(booking.checkedOutAt),
            ts(booking.cancelledAt),
            ts(booking.noShowAt),
            booking.createdBy.type,
            booking.createdBy.id,
            booking.version,
            ts(booking.createdAt),
            ts(booking.updatedAt),
            booking.bookingForOther,
            booking.stayingGuestId,
            ts(booking.folioLockedAt),
        )
    }

    override fun update(booking: Booking): Boolean =
        jdbc.update(
            """
            UPDATE bookings SET source = ?, status = ?, check_in_at = ?, check_out_at = ?, voucher_code = ?, hold_expires_at = ?,
                note = ?, cancel_reason = ?, confirmed_at = ?, checked_in_at = ?, checked_out_at = ?, cancelled_at = ?,
                no_show_at = ?, version = ?, updated_at = ?, booker_guest_id = ?, booking_for_other = ?, staying_guest_id = ?,
                folio_locked_at = ?
            WHERE accommodation_id = ? AND id = ? AND version = ?
            """.trimIndent(),
            booking.source.name,
            booking.status.name,
            ts(booking.checkInAt),
            ts(booking.checkOutAt),
            booking.voucherCode,
            ts(booking.holdExpiresAt),
            booking.note,
            booking.cancelReason,
            ts(booking.confirmedAt),
            ts(booking.checkedInAt),
            ts(booking.checkedOutAt),
            ts(booking.cancelledAt),
            ts(booking.noShowAt),
            booking.version,
            ts(booking.updatedAt),
            booking.bookerGuestId,
            booking.bookingForOther,
            booking.stayingGuestId,
            ts(booking.folioLockedAt),
            booking.accommodationId,
            booking.id,
            booking.version - 1,
        ) == 1

    override fun lastCodeSequence(
        accommodationId: String,
        prefix: String,
    ): Int {
        val start = prefix.length + 1
        return jdbc.queryForObject(
            """
            SELECT COALESCE(MAX(CASE WHEN substring(code FROM ?) ~ '^[0-9]{1,9}$' THEN CAST(substring(code FROM ?) AS integer) END), 0)
            FROM bookings WHERE accommodation_id = ? AND left(code, ?) = ?
            """.trimIndent(),
            Int::class.java,
            start,
            start,
            accommodationId,
            prefix.length,
            prefix,
        ) ?: 0
    }

    override fun rooms(
        accommodationId: String,
        bookingIds: Collection<String>,
    ): List<BookingRoom> {
        val ids = bookingIds.distinct()
        if (ids.isEmpty()) return emptyList()
        return jdbc.query(
            "$SELECT_ROOM WHERE accommodation_id = ? AND booking_id IN (${marks(ids.size)}) ORDER BY booking_id, created_at, id",
            ROOM,
            accommodationId,
            *ids.toTypedArray(),
        )
    }

    override fun insertRoom(room: BookingRoom) {
        jdbc.update(
            """
            INSERT INTO reservations (id, accommodation_id, booking_id, room_type_id, room_id, rate_plan, base_amount, room_total,
                priced_dates, status, checked_in_at, checked_out_at, created_at, updated_at, no_show_at, reinstated_at, expires_at,
                stay_kind)
            SELECT ?, ?, ?, ?, ?, ?, ?, ?, CAST(? AS jsonb), ?, ?, ?, ?, ?, ?, ?, check_out_at, 'BOOKING' FROM bookings
            WHERE accommodation_id = ? AND id = ?
            """.trimIndent(),
            room.id,
            room.accommodationId,
            room.bookingId,
            room.roomTypeId,
            room.roomId,
            room.ratePlan.name,
            room.baseAmount,
            room.roomTotal,
            pricedDates(room.pricedDates),
            room.status.name,
            ts(room.checkedInAt),
            ts(room.checkedOutAt),
            ts(room.createdAt),
            ts(room.updatedAt),
            ts(room.noShowAt),
            ts(room.reinstatedAt),
            room.accommodationId,
            room.bookingId,
        )
    }

    override fun updateRoom(room: BookingRoom) {
        jdbc.update(
            """
            UPDATE reservations SET room_type_id = ?, room_id = ?, rate_plan = ?, base_amount = ?, room_total = ?,
                priced_dates = CAST(? AS jsonb), status = ?, checked_in_at = ?, checked_out_at = ?, updated_at = ?,
                no_show_at = ?, reinstated_at = ?, checkout_requested_at = ?,
                expires_at = CASE WHEN code IS NULL THEN (
                    SELECT b.check_out_at FROM bookings b WHERE b.id = reservations.booking_id
                        AND b.accommodation_id = reservations.accommodation_id
                ) ELSE expires_at END
            WHERE accommodation_id = ? AND id = ?
            """.trimIndent(),
            room.roomTypeId,
            room.roomId,
            room.ratePlan.name,
            room.baseAmount,
            room.roomTotal,
            pricedDates(room.pricedDates),
            room.status.name,
            ts(room.checkedInAt),
            ts(room.checkedOutAt),
            ts(room.updatedAt),
            ts(room.noShowAt),
            ts(room.reinstatedAt),
            ts(room.checkoutRequestedAt),
            room.accommodationId,
            room.id,
        )
    }

    override fun releaseStay(stay: ReleasedStay) {
        jdbc.update(
            """
            UPDATE reservations SET code = NULL, starts_at = NULL, occupancy_applied_at = NULL, checkout_finalized_at = NULL,
                expires_at = ?
            WHERE accommodation_id = ? AND id = ? AND booking_id IS NOT NULL AND status = 'PENDING'
            """.trimIndent(),
            ts(stay.expiresAt),
            stay.accommodationId,
            stay.bookingRoomId,
        )
    }

    override fun findStayRoom(
        accommodationId: String,
        reservationId: String,
    ): BookingRoom? =
        jdbc
            .query(
                "$SELECT_ROOM WHERE accommodation_id = ? AND booking_id IS NOT NULL AND id = ?",
                ROOM,
                accommodationId,
                reservationId,
            ).singleOrNull()

    override fun findAdmittedAt(
        accommodationId: String,
        reservationId: String,
    ): Instant? =
        jdbc
            .query(
                "SELECT checked_in_at FROM reservations WHERE accommodation_id = ? AND id = ?",
                { rs, _ -> rs.getTimestamp("checked_in_at")?.toInstant() },
                accommodationId,
                reservationId,
            ).singleOrNull()

    override fun ownedStays(
        accommodationId: String,
        reservationIds: Collection<String>,
    ): Set<String> {
        val ids = reservationIds.toSet()
        if (ids.isEmpty()) return emptySet()
        return jdbc
            .queryForList(
                "SELECT id FROM reservations WHERE booking_id IS NOT NULL AND code IS NOT NULL AND accommodation_id = ? AND id IN (${marks(
                    ids.size,
                )})",
                String::class.java,
                accommodationId,
                *ids.toTypedArray(),
            ).filterNotNull()
            .toSet()
    }

    override fun awaitingArrival(accommodationId: String): List<Booking> =
        jdbc.query(
            "$SELECT_BOOKING WHERE b.accommodation_id = ? AND b.status IN ('HOLD', 'CONFIRMED') ORDER BY b.check_in_at, b.id",
            BOOKING,
            accommodationId,
        )

    override fun codes(
        accommodationId: String,
        bookingIds: Collection<String>,
    ): Map<String, String> {
        val ids = bookingIds.toSet()
        if (ids.isEmpty()) return emptyMap()
        return jdbc
            .query(
                "SELECT id, code FROM bookings WHERE accommodation_id = ? AND id IN (${marks(ids.size)})",
                { r, _ -> r.getString("id") to r.getString("code") },
                accommodationId,
                *ids.toTypedArray(),
            ).toMap()
    }

    override fun checkouts(
        accommodationId: String,
        bookingIds: Collection<String>,
    ): List<BookingCheckout> {
        if (bookingIds.isEmpty()) return emptyList()
        return jdbc.query(
            "$SELECT_CHECKOUT WHERE accommodation_id = ? AND booking_id IN (${marks(bookingIds.size)})",
            CHECKOUT,
            accommodationId,
            *bookingIds.toTypedArray(),
        )
    }

    override fun findCheckout(
        accommodationId: String,
        bookingId: String,
        lock: Boolean,
    ): BookingCheckout? =
        jdbc
            .query(
                "$SELECT_CHECKOUT WHERE accommodation_id = ? AND booking_id = ?${if (lock) " FOR UPDATE" else ""}",
                CHECKOUT,
                accommodationId,
                bookingId,
            ).singleOrNull()

    override fun guestCheckoutRequests(
        accommodationId: String,
        bookingIds: Collection<String>,
    ): Map<String, Instant> {
        val ids = bookingIds.toSet()
        if (ids.isEmpty()) return emptyMap()
        val marks = marks(ids.size)
        return jdbc
            .query(
                """
                SELECT booking_id, MIN(requested_at) AS requested_at FROM (
                    SELECT booking_id, initiated_at AS requested_at FROM booking_checkouts
                    WHERE accommodation_id = ? AND booking_id IN ($marks) AND trigger_source = 'GUEST' AND finalized_at IS NULL
                    UNION ALL
                    SELECT booking_id, checkout_requested_at FROM reservations
                    WHERE accommodation_id = ? AND booking_id IN ($marks) AND status = 'IN_HOUSE' AND checkout_requested_at IS NOT NULL
                ) requests GROUP BY booking_id
                """.trimIndent(),
                { rs, _ -> rs.getString("booking_id") to rs.instant("requested_at")!! },
                accommodationId,
                *ids.toTypedArray(),
                accommodationId,
                *ids.toTypedArray(),
            ).toMap()
    }

    override fun insertCheckout(checkout: BookingCheckout) {
        jdbc.update(
            """
            INSERT INTO booking_checkouts (id, accommodation_id, booking_id, trigger_source, inspection_required, inspection_task_ids,
                inspection_completed_at, charges_recorded_at, charges_recorded_by, invoice_printed_at, invoice_printed_by,
                key_returned_at, key_returned_by, finalized_at, finalized_by, initiated_at, initiated_by, created_at, updated_at,
                inspection_skipped_at)
            VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
            """.trimIndent(),
        ) { statement ->
            bind(
                statement,
                checkout.id,
                checkout.accommodationId,
                checkout.bookingId,
                checkout.trigger.name,
                checkout.inspectionRequired,
                checkout.inspectionTaskIds,
                ts(checkout.inspectionCompletedAt),
                ts(checkout.chargesRecordedAt),
                checkout.chargesRecordedBy,
                ts(checkout.invoicePrintedAt),
                checkout.invoicePrintedBy,
                ts(checkout.keyReturnedAt),
                checkout.keyReturnedBy,
                ts(checkout.finalizedAt),
                checkout.finalizedBy,
                ts(checkout.initiatedAt),
                checkout.initiatedBy,
                ts(checkout.createdAt),
                ts(checkout.updatedAt),
                ts(checkout.inspectionSkippedAt),
            )
        }
    }

    override fun deleteCheckout(
        accommodationId: String,
        checkoutId: String,
    ) {
        jdbc.update("DELETE FROM booking_checkouts WHERE accommodation_id = ? AND id = ?", accommodationId, checkoutId)
    }

    override fun updateCheckout(checkout: BookingCheckout) {
        jdbc.update(
            """
            UPDATE booking_checkouts SET inspection_required = ?, inspection_task_ids = ?, inspection_skipped_at = ?,
                inspection_completed_at = ?, charges_recorded_at = ?,
                charges_recorded_by = ?, invoice_printed_at = ?, invoice_printed_by = ?, key_returned_at = ?, key_returned_by = ?,
                finalized_at = ?, finalized_by = ?, updated_at = ?
            WHERE accommodation_id = ? AND id = ?
            """.trimIndent(),
        ) { statement ->
            bind(
                statement,
                checkout.inspectionRequired,
                checkout.inspectionTaskIds,
                ts(checkout.inspectionSkippedAt),
                ts(checkout.inspectionCompletedAt),
                ts(checkout.chargesRecordedAt),
                checkout.chargesRecordedBy,
                ts(checkout.invoicePrintedAt),
                checkout.invoicePrintedBy,
                ts(checkout.keyReturnedAt),
                checkout.keyReturnedBy,
                ts(checkout.finalizedAt),
                checkout.finalizedBy,
                ts(checkout.updatedAt),
                checkout.accommodationId,
                checkout.id,
            )
        }
    }

    override fun appendHistory(entry: BookingHistoryEntry) {
        jdbc.update(
            """
            INSERT INTO booking_history (id, accommodation_id, booking_id, action, actor_type, actor_id, detail, created_at)
            VALUES (?, ?, ?, ?, ?, ?, CAST(? AS jsonb), ?)
            """.trimIndent(),
            entry.id,
            entry.accommodationId,
            entry.bookingId,
            entry.action.value,
            entry.actor?.type,
            entry.actor?.id,
            JSON.writeValueAsString(entry.detail),
            ts(entry.createdAt),
        )
    }

    override fun roomMoves(
        accommodationId: String,
        bookingIds: Collection<String>,
    ): List<RoomMove> {
        val ids = bookingIds.distinct()
        if (ids.isEmpty()) return emptyList()
        return jdbc.query(
            """
            SELECT detail ->> 'bookingRoomId' AS booking_room_id, detail ->> 'fromRoomId' AS from_room_id,
                detail ->> 'fromRoomTypeId' AS from_room_type_id, detail ->> 'toRoomId' AS to_room_id,
                detail ->> 'toRoomTypeId' AS to_room_type_id, created_at
            FROM booking_history
            WHERE accommodation_id = ? AND booking_id IN (${marks(ids.size)}) AND action = ?
                AND detail ->> 'bookingRoomId' IS NOT NULL AND detail ->> 'fromRoomId' IS NOT NULL
                AND detail ->> 'toRoomId' IS NOT NULL AND detail ->> 'fromRoomTypeId' IS NOT NULL
                AND detail ->> 'toRoomTypeId' IS NOT NULL
            ORDER BY created_at, id
            """.trimIndent(),
            { rs, _ ->
                RoomMove(
                    rs.getString("booking_room_id"),
                    rs.getString("from_room_id"),
                    rs.getString("from_room_type_id"),
                    rs.getString("to_room_id"),
                    rs.getString("to_room_type_id"),
                    rs.instant("created_at")!!,
                )
            },
            accommodationId,
            *ids.toTypedArray(),
            BookingHistoryAction.ROOM_MOVED.value,
        )
    }

    override fun search(
        accommodationId: String,
        search: BookingSearch,
    ): BookingPage {
        val where = StringBuilder("b.accommodation_id = ?")
        val args = mutableListOf<Any>(accommodationId)
        search.status?.let {
            where.append(" AND b.status = ?")
            args += it.name
        }
        if (search.checkoutPending) {
            where.append(
                " " +
                    """
                    AND b.status = 'CHECKED_IN' AND (
                       EXISTS (SELECT 1 FROM booking_checkouts c
                           WHERE c.accommodation_id = b.accommodation_id AND c.booking_id = b.id AND c.finalized_at IS NULL)
                       OR EXISTS (SELECT 1 FROM reservations r
                           WHERE r.accommodation_id = b.accommodation_id AND r.booking_id = b.id
                           AND r.status = 'IN_HOUSE' AND r.checkout_requested_at IS NOT NULL)
                    )
                    """.trimIndent(),
            )
        }
        search.source?.let {
            where.append(" AND b.source = ?")
            args += it.name
        }
        search.stayFrom?.let {
            if (search.overdueAt == null) {
                where.append(" AND b.check_out_at > ?")
                args += ts(it)!!
            } else {
                // An overdue in-house stay has not ended yet, whatever its planned check-out says.
                where.append(" AND (b.check_out_at > ? OR $OVERDUE)")
                args += ts(it)!!
                args += ts(search.overdueAt)!!
            }
        }
        search.stayTo?.let {
            where.append(" AND b.check_in_at < ?")
            args += ts(it)!!
        }
        search.guestId?.let {
            where.append(" AND (b.booker_guest_id = ? OR b.staying_guest_id = ?")
            args += it
            args += it
            if (search.personBookingIds.isNotEmpty()) {
                where.append(" OR b.id IN (${marks(search.personBookingIds.size)})")
                args.addAll(search.personBookingIds)
            }
            where.append(")")
        }
        search.roomTypeId?.let {
            where.append(
                " AND EXISTS (SELECT 1 FROM reservations r WHERE r.accommodation_id = b.accommodation_id" +
                    " AND r.booking_id = b.id AND r.room_type_id = ?)",
            )
            args += it
        }
        search.text?.let { text ->
            where.append(" AND (strpos(upper(b.code), upper(?)) > 0")
            args += text
            if (search.bookerIds.isNotEmpty()) {
                where.append(" OR b.booker_guest_id IN (${marks(search.bookerIds.size)})")
                args.addAll(search.bookerIds)
                where.append(" OR b.staying_guest_id IN (${marks(search.bookerIds.size)})")
                args.addAll(search.bookerIds)
            }
            where.append(")")
        }
        // Overdue first, the longest overdue leading; the rest keep the newest-first order.
        val overdueFirst =
            search.overdueAt
                ?.let {
                    args += ts(it)!!
                    args += ts(it)!!
                    "($OVERDUE) DESC, CASE WHEN $OVERDUE THEN b.check_out_at END ASC NULLS LAST, "
                }.orEmpty()
        args += search.size + 1
        args += search.page.toLong() * search.size
        val rows =
            jdbc.query(
                "$SELECT_BOOKING WHERE $where ORDER BY ${overdueFirst}b.created_at DESC, b.id DESC LIMIT ? OFFSET ?",
                BOOKING,
                *args.toTypedArray(),
            )
        return BookingPage(rows.take(search.size), rows.size > search.size)
    }

    override fun claims(
        accommodationId: String,
        roomIds: Set<String>?,
        from: Instant,
        to: Instant,
        excludeBookingId: String?,
        now: Instant,
    ): List<RoomClaim> {
        if (roomIds != null && roomIds.isEmpty()) return emptyList()
        val sql =
            StringBuilder(
                """
                SELECT br.room_id, br.booking_id, br.id, br.status, CASE WHEN br.status = 'IN_HOUSE' THEN COALESCE(br.checked_in_at,b.check_in_at) ELSE b.check_in_at END AS check_in_at,
                    CASE WHEN br.status = 'IN_HOUSE' THEN COALESCE(br.expires_at,b.check_out_at) ELSE b.check_out_at END AS check_out_at
                FROM reservations br JOIN bookings b ON b.id = br.booking_id AND b.accommodation_id = br.accommodation_id
                WHERE br.accommodation_id = ? AND br.room_id IS NOT NULL AND br.status IN ('PENDING', 'IN_HOUSE')
                    AND b.status IN ('HOLD', 'CONFIRMED', 'CHECKED_IN')
                    AND NOT (b.status = 'HOLD' AND b.hold_expires_at <= ?)
                    AND (CASE WHEN br.status = 'IN_HOUSE' THEN COALESCE(br.checked_in_at,b.check_in_at) ELSE b.check_in_at END) < ?
                    AND ((br.status = 'IN_HOUSE' AND COALESCE(br.expires_at,b.check_out_at) <= ?) OR
                        (CASE WHEN br.status = 'IN_HOUSE' THEN COALESCE(br.expires_at,b.check_out_at) ELSE b.check_out_at END) > ?)
                """.trimIndent(),
            )
        val args = mutableListOf<Any>(accommodationId, ts(now)!!, ts(to)!!, ts(now)!!, ts(from)!!)
        roomIds?.let {
            sql.append(" AND br.room_id IN (${marks(it.size)})")
            args.addAll(it)
        }
        excludeBookingId?.let {
            sql.append(" AND br.booking_id <> ?")
            args += it
        }
        sql.append(" ORDER BY br.room_id, b.check_in_at, br.id")
        return jdbc.query(sql.toString(), CLAIM, *args.toTypedArray())
    }

    override fun attentionClaims(
        accommodationId: String,
        from: Instant,
        to: Instant,
        now: Instant,
    ): List<BookingAttentionClaim> =
        jdbc.query(
            """
            SELECT br.id, br.room_id, br.status,
                CASE WHEN br.status = 'IN_HOUSE' THEN COALESCE(br.checked_in_at,b.check_in_at) ELSE b.check_in_at END AS check_in_at,
                CASE WHEN br.status = 'IN_HOUSE' THEN COALESCE(br.expires_at,b.check_out_at) ELSE b.check_out_at END AS check_out_at
            FROM reservations br JOIN bookings b ON b.id = br.booking_id AND b.accommodation_id = br.accommodation_id
            WHERE br.accommodation_id = ? AND br.status IN ('PENDING', 'IN_HOUSE')
                AND b.status IN ('HOLD', 'CONFIRMED', 'CHECKED_IN')
                AND NOT (b.status = 'HOLD' AND b.hold_expires_at <= ?)
                AND (CASE WHEN br.status = 'IN_HOUSE' THEN COALESCE(br.checked_in_at,b.check_in_at) ELSE b.check_in_at END) < ?
                AND ((br.status = 'IN_HOUSE' AND COALESCE(br.expires_at,b.check_out_at) <= ?) OR
                    (CASE WHEN br.status = 'IN_HOUSE' THEN COALESCE(br.expires_at,b.check_out_at) ELSE b.check_out_at END) > ?)
            ORDER BY br.room_id NULLS LAST, b.check_in_at, br.id
            """.trimIndent(),
            { rs, _ ->
                BookingAttentionClaim(
                    rs.getString("id"),
                    rs.getString("room_id"),
                    rs.getTimestamp("check_in_at").toInstant(),
                    rs.getTimestamp("check_out_at").toInstant(),
                    rs.getString("status") == BookingRoomStatus.IN_HOUSE.name,
                )
            },
            accommodationId,
            ts(now),
            ts(to),
            ts(now),
            ts(from),
        )

    override fun inHouseAt(
        accommodationId: String,
        at: Instant,
    ): List<RoomClaim> =
        jdbc.query(
            """
            SELECT br.room_id, br.booking_id, br.id, 'IN_HOUSE' AS status,
                COALESCE(br.checked_in_at, b.check_in_at) AS check_in_at, COALESCE(br.expires_at, b.check_out_at) AS check_out_at
            FROM reservations br JOIN bookings b ON b.id = br.booking_id AND b.accommodation_id = br.accommodation_id
            WHERE br.accommodation_id = ? AND br.room_id IS NOT NULL AND br.status IN ('IN_HOUSE', 'CHECKED_OUT')
                AND b.status IN ('CHECKED_IN', 'CHECKED_OUT')
                AND br.checked_in_at <= ? AND (br.checked_out_at IS NULL OR br.checked_out_at > ?)
            ORDER BY br.room_id, b.check_in_at, br.id
            """.trimIndent(),
            CLAIM,
            accommodationId,
            ts(at),
            ts(at),
        )

    override fun typeClaims(
        accommodationId: String,
        roomTypeId: String,
        from: Instant,
        to: Instant,
        excludeBookingId: String?,
        now: Instant,
    ): List<RoomTypeClaim> {
        val sql =
            StringBuilder(
                """
                SELECT br.id, br.status, CASE WHEN br.status = 'IN_HOUSE' THEN COALESCE(br.checked_in_at,b.check_in_at) ELSE b.check_in_at END AS check_in_at,
                    CASE WHEN br.status = 'IN_HOUSE' THEN COALESCE(br.expires_at,b.check_out_at) ELSE b.check_out_at END AS check_out_at
                FROM reservations br JOIN bookings b ON b.id = br.booking_id AND b.accommodation_id = br.accommodation_id
                WHERE br.accommodation_id = ? AND br.room_type_id = ? AND br.status IN ('PENDING', 'IN_HOUSE')
                    AND b.status IN ('HOLD', 'CONFIRMED', 'CHECKED_IN')
                    AND NOT (b.status = 'HOLD' AND b.hold_expires_at <= ?)
                    AND (CASE WHEN br.status = 'IN_HOUSE' THEN COALESCE(br.checked_in_at,b.check_in_at) ELSE b.check_in_at END) < ?
                    AND ((br.status = 'IN_HOUSE' AND COALESCE(br.expires_at,b.check_out_at) <= ?) OR
                        (CASE WHEN br.status = 'IN_HOUSE' THEN COALESCE(br.expires_at,b.check_out_at) ELSE b.check_out_at END) > ?)
                """.trimIndent(),
            )
        val args = mutableListOf<Any>(accommodationId, roomTypeId, ts(now)!!, ts(to)!!, ts(now)!!, ts(from)!!)
        excludeBookingId?.let {
            sql.append(" AND br.booking_id <> ?")
            args += it
        }
        return jdbc.query(
            sql.toString(),
            { rs, _ ->
                RoomTypeClaim(
                    rs.getString("id"),
                    rs.instant("check_in_at")!!,
                    rs.instant("check_out_at")!!,
                    rs.getString("status") == BookingRoomStatus.IN_HOUSE.name,
                )
            },
            *args.toTypedArray(),
        )
    }

    override fun overlapping(
        accommodationId: String,
        from: Instant,
        to: Instant,
        statuses: Set<BookingStatus>,
        now: Instant,
    ): List<Booking> {
        if (statuses.isEmpty()) return emptyList()
        return jdbc.query(
            "$SELECT_BOOKING WHERE b.accommodation_id = ? AND b.status IN (${marks(statuses.size)}) " +
                "AND ((b.check_in_at < ? AND (b.check_out_at > ? OR ($OVERDUE AND ? > ? AND EXISTS (SELECT 1 FROM reservations br " +
                "WHERE br.booking_id = b.id AND br.accommodation_id = b.accommodation_id AND br.status = 'IN_HOUSE')))) " +
                "OR EXISTS (SELECT 1 FROM reservations actual WHERE actual.booking_id = b.id " +
                "AND actual.accommodation_id = b.accommodation_id AND actual.checked_in_at < ? " +
                "AND actual.status IN ('IN_HOUSE','CHECKED_OUT') AND (COALESCE(actual.checked_out_at,actual.expires_at) > ? " +
                "OR (actual.status = 'IN_HOUSE' AND actual.expires_at <= ? AND ? > ?)))) " +
                "ORDER BY b.check_in_at, b.id",
            BOOKING,
            accommodationId,
            *statuses.map { it.name }.toTypedArray(),
            ts(to),
            ts(from),
            ts(now),
            ts(now),
            ts(from),
            ts(to),
            ts(from),
            ts(now),
            ts(now),
            ts(from),
        )
    }

    override fun unassigned(
        accommodationId: String,
        statuses: Set<BookingStatus>,
        limit: Int,
    ): UnassignedBookingRooms {
        if (statuses.isEmpty()) return UnassignedBookingRooms(0, emptyList())
        val live = BookingRoomStatus.entries.filter { it.live }
        val waiting =
            "FROM reservations r JOIN bookings b ON b.id = r.booking_id AND b.accommodation_id = r.accommodation_id " +
                "WHERE r.accommodation_id = ? AND r.room_id IS NULL AND r.status IN (${marks(live.size)}) " +
                "AND b.status IN (${marks(statuses.size)})"
        val scope = arrayOf(accommodationId, *live.map { it.name }.toTypedArray(), *statuses.map { it.name }.toTypedArray())
        val total = jdbc.queryForObject("SELECT count(*) $waiting", Int::class.java, *scope) ?: 0
        val ids =
            jdbc
                .queryForList(
                    "SELECT r.id $waiting ORDER BY b.check_in_at, b.id, r.created_at, r.id LIMIT ?",
                    String::class.java,
                    *scope,
                    limit,
                ).filterNotNull()
        if (ids.isEmpty()) return UnassignedBookingRooms(total, emptyList())
        val rows =
            jdbc
                .query(
                    "$SELECT_ROOM WHERE accommodation_id = ? AND id IN (${marks(ids.size)})",
                    ROOM,
                    accommodationId,
                    *ids.toTypedArray(),
                ).associateBy { it.id }
        val bookingIds = rows.values.map { it.bookingId }.distinct()
        val bookings =
            jdbc
                .query(
                    "$SELECT_BOOKING WHERE b.accommodation_id = ? AND b.id IN (${marks(bookingIds.size)})",
                    BOOKING,
                    accommodationId,
                    *bookingIds.toTypedArray(),
                ).associateBy { it.id }
        return UnassignedBookingRooms(
            total,
            ids.map { id ->
                val row = rows.getValue(id)
                UnassignedBookingRoom(bookings.getValue(row.bookingId), row)
            },
        )
    }

    override fun activity(
        accommodationId: String,
        from: Instant,
        to: Instant,
        pricedFrom: LocalDate,
        pricedTo: LocalDate,
    ): List<Booking> =
        jdbc.query(
            """
            $SELECT_BOOKING WHERE b.accommodation_id = ? AND (
                (b.check_in_at < ? AND b.check_out_at > ?)
                OR (b.check_out_at >= ? AND b.check_out_at < ?)
                OR (b.checked_in_at >= ? AND b.checked_in_at < ?)
                OR (b.checked_out_at >= ? AND b.checked_out_at < ?)
                OR (b.cancelled_at >= ? AND b.cancelled_at < ?)
                OR (b.no_show_at >= ? AND b.no_show_at < ?)
                OR EXISTS (
                    SELECT 1 FROM reservations r, jsonb_array_elements(r.priced_dates) d
                    WHERE r.booking_id = b.id AND r.accommodation_id = b.accommodation_id
                        AND d->>'date' >= ? AND d->>'date' <= ?
                )
                OR EXISTS (
                    SELECT 1 FROM reservations r
                    WHERE r.booking_id = b.id AND r.accommodation_id = b.accommodation_id
                        AND r.checked_in_at IS NOT NULL AND r.status IN ('IN_HOUSE','CHECKED_OUT') AND (
                            (r.checked_in_at < ? AND COALESCE(r.checked_out_at,r.expires_at) > ?)
                            OR (r.checked_out_at >= ? AND r.checked_out_at < ?)
                            OR (r.expires_at >= ? AND r.expires_at < ?)
                        )
                )
            ) ORDER BY b.check_in_at, b.id
            """.trimIndent(),
            BOOKING,
            accommodationId,
            ts(to),
            ts(from),
            *Array(5) { listOf(ts(from), ts(to)) }.flatMap { it }.toTypedArray(),
            pricedFrom.toString(),
            pricedTo.toString(),
            ts(to),
            ts(from),
            ts(from),
            ts(to),
            ts(from),
            ts(to),
        )

    override fun dueHolds(
        now: Instant,
        after: BookingJobCursor?,
        limit: Int,
    ): List<BookingJobCandidate> = jobScan("status = 'HOLD' AND hold_expires_at <= ?", "hold_expires_at", now, after, limit)

    override fun noShowCandidates(
        now: Instant,
        after: BookingJobCursor?,
        limit: Int,
    ): List<BookingJobCandidate> =
        jobScan(
            "(status = 'CONFIRMED' AND checked_in_at IS NULL OR status = 'CHECKED_IN' AND EXISTS (" +
                "SELECT 1 FROM reservations r WHERE r.booking_id = bookings.id AND r.status = 'PENDING')) AND check_in_at <= ?",
            "check_in_at",
            now,
            after,
            limit,
        )

    private fun jobScan(
        due: String,
        at: String,
        now: Instant,
        after: BookingJobCursor?,
        limit: Int,
    ): List<BookingJobCandidate> {
        val args = mutableListOf<Any>(ts(now)!!)
        val keyset =
            after
                ?.let {
                    args += ts(it.at)!!
                    args += it.id
                    " AND ($at, id) > (?, ?)"
                }.orEmpty()
        args += limit
        return jdbc.query(
            "SELECT id, accommodation_id, $at AS due_at FROM bookings WHERE $due$keyset ORDER BY $at, id LIMIT ?",
            { rs, _ -> BookingJobCandidate(rs.getString("id"), rs.getString("accommodation_id"), rs.instant("due_at")!!) },
            *args.toTypedArray(),
        )
    }

    private companion object {
        val JSON = ObjectMapper()

        const val SELECT_BOOKING =
            "SELECT b.id, b.accommodation_id, b.code, b.booker_guest_id, b.source, b.status, b.check_in_at, b.check_out_at, " +
                "b.voucher_code, b.hold_expires_at, b.note, b.cancel_reason, b.confirmed_at, b.checked_in_at, b.checked_out_at, " +
                "b.cancelled_at, b.no_show_at, b.created_by_actor_type, b.created_by_actor_id, b.version, b.created_at, " +
                "b.updated_at, b.booking_for_other, b.staying_guest_id, b.folio_locked_at FROM bookings b"

        /** [Booking.overdue] in SQL; binds the instant it is judged at. */
        const val OVERDUE = "b.status = 'CHECKED_IN' AND b.check_out_at <= ?"

        const val SELECT_ROOM =
            "SELECT id, accommodation_id, booking_id, room_type_id, room_id, rate_plan, base_amount, room_total, priced_dates, status, " +
                "CASE WHEN code IS NOT NULL THEN id END AS reservation_id, checked_in_at, checked_out_at, created_at, updated_at, " +
                "no_show_at, reinstated_at, checkout_requested_at FROM reservations"

        const val SELECT_CHECKOUT =
            "SELECT id, accommodation_id, booking_id, trigger_source, inspection_required, inspection_task_ids, " +
                "inspection_completed_at, charges_recorded_at, charges_recorded_by, invoice_printed_at, invoice_printed_by, " +
                "key_returned_at, key_returned_by, finalized_at, finalized_by, initiated_at, initiated_by, created_at, updated_at, " +
                "inspection_skipped_at FROM booking_checkouts"

        val CHECKOUT =
            RowMapper { rs, _ ->
                @Suppress("UNCHECKED_CAST")
                val tasks = (rs.getArray("inspection_task_ids").array as Array<String>).toList()
                BookingCheckout(
                    rs.getString("id"),
                    rs.getString("accommodation_id"),
                    rs.getString("booking_id"),
                    CheckoutTrigger.valueOf(rs.getString("trigger_source")),
                    rs.getBoolean("inspection_required"),
                    tasks,
                    rs.instant("inspection_completed_at"),
                    rs.instant("charges_recorded_at"),
                    rs.getString("charges_recorded_by"),
                    rs.instant("invoice_printed_at"),
                    rs.getString("invoice_printed_by"),
                    rs.instant("key_returned_at"),
                    rs.getString("key_returned_by"),
                    rs.instant("finalized_at"),
                    rs.getString("finalized_by"),
                    rs.instant("initiated_at")!!,
                    rs.getString("initiated_by"),
                    rs.instant("created_at")!!,
                    rs.instant("updated_at")!!,
                    rs.instant("inspection_skipped_at"),
                )
            }

        val BOOKING =
            RowMapper { rs, _ ->
                Booking(
                    rs.getString("id"),
                    rs.getString("accommodation_id"),
                    rs.getString("code"),
                    rs.getString("booker_guest_id"),
                    BookingSource.valueOf(rs.getString("source")),
                    BookingStatus.valueOf(rs.getString("status")),
                    rs.instant("check_in_at")!!,
                    rs.instant("check_out_at")!!,
                    rs.getString("voucher_code"),
                    rs.instant("hold_expires_at"),
                    rs.getString("note"),
                    rs.getString("cancel_reason"),
                    rs.instant("confirmed_at"),
                    rs.instant("checked_in_at"),
                    rs.instant("checked_out_at"),
                    rs.instant("cancelled_at"),
                    rs.instant("no_show_at"),
                    BookingActorRef(rs.getString("created_by_actor_type"), rs.getString("created_by_actor_id")),
                    rs.getLong("version"),
                    rs.instant("created_at")!!,
                    rs.instant("updated_at")!!,
                    rs.getBoolean("booking_for_other"),
                    rs.getString("staying_guest_id"),
                    rs.instant("folio_locked_at"),
                )
            }

        val ROOM =
            RowMapper { rs, _ ->
                BookingRoom(
                    rs.getString("id"),
                    rs.getString("accommodation_id"),
                    rs.getString("booking_id"),
                    rs.getString("room_type_id"),
                    rs.getString("room_id"),
                    RatePlan.valueOf(rs.getString("rate_plan")),
                    rs.getLong("base_amount"),
                    rs.getLong("room_total"),
                    BookingRoomStatus.valueOf(rs.getString("status")),
                    rs.getString("reservation_id"),
                    rs.instant("checked_in_at"),
                    rs.instant("checked_out_at"),
                    rs.instant("created_at")!!,
                    rs.instant("updated_at")!!,
                    JSON.readTree(rs.getString("priced_dates")).map {
                        PricedDate(
                            LocalDate.parse(it["date"].asText()),
                            it["amount"].asLong(),
                            it["roomId"]?.takeUnless { id -> id.isNull }?.asText(),
                            it["roomTypeId"]?.takeUnless { id -> id.isNull }?.asText(),
                        )
                    },
                    rs.instant("no_show_at"),
                    rs.instant("reinstated_at"),
                    rs.instant("checkout_requested_at"),
                )
            }

        val OCCUPANT =
            RowMapper { rs, _ ->
                BookingOccupant(
                    rs.getString("id"),
                    rs.getString("booking_room_id"),
                    rs.getString("identity_id"),
                    rs.getString("guest_id"),
                    AgeGroup.valueOf(rs.getString("age_group")),
                    rs.getBoolean("is_primary"),
                )
            }

        val CLAIM =
            RowMapper { rs, _ ->
                RoomClaim(
                    rs.getString("room_id"),
                    rs.getString("booking_id"),
                    rs.getString("id"),
                    rs.instant("check_in_at")!!,
                    rs.instant("check_out_at")!!,
                    rs.getString("status") == BookingRoomStatus.IN_HOUSE.name,
                )
            }

        fun ts(instant: Instant?): Timestamp? = instant?.let(Timestamp::from)

        /**
         * `reservations.priced_dates`: `[{"date": "yyyy-MM-dd", "amount": VND}]` in date order; a night slept before a
         * room move also names its `roomId` and `roomTypeId`.
         */
        fun pricedDates(dates: List<PricedDate>): String =
            JSON.writeValueAsString(
                dates.map { date ->
                    linkedMapOf<String, Any>("date" to date.date.toString(), "amount" to date.amount).apply {
                        date.roomTypeId?.let {
                            put("roomId", requireNotNull(date.roomId) { "A hosted night names its room" })
                            put("roomTypeId", it)
                        }
                    }
                },
            )

        /** Positional parameters; a `List<String>` binds as `text[]`. */
        fun bind(
            statement: PreparedStatement,
            vararg values: Any?,
        ) {
            values.forEachIndexed { index, value ->
                if (value is List<*>) {
                    statement.setArray(index + 1, statement.connection.createArrayOf("text", value.map { it as String }.toTypedArray()))
                } else {
                    statement.setObject(index + 1, value)
                }
            }
        }

        fun marks(count: Int) = List(count) { "?" }.joinToString(", ")

        fun ResultSet.instant(column: String) = getTimestamp(column)?.toInstant()
    }
}
