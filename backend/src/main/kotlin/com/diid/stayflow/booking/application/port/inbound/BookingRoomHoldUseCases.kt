package com.diid.stayflow.booking.application.port.inbound

import com.diid.stayflow.booking.application.query.BookingRoomHoldQuery
import com.diid.stayflow.booking.application.result.RoomWithdrawalResult

/**
 * System ports for reservation's Guest QR stays (decision B3): no room is sold twice in any mode where bookings exist.
 * No actor; each joins the caller's transaction.
 *
 * ```text
 * reservation create / expiry ─► LockBookingRoom (before any row lock) ─► authorize ─► HasBookingRoomHold ─► write
 * ```
 */
fun interface LockBookingRoomUseCase {
    /** Booking's `pg_advisory_xact_lock` of the room and its room type, the keys a booking write takes. */
    fun execute(
        accommodationId: String,
        roomId: String,
    )
}

fun interface HasBookingRoomHoldUseCase {
    /**
     * True when a live booking row holds the room over the stay (an overdue in-house row holds it open-ended), or when
     * the room's type has no bookable room left for it once every live row, assigned or not, is counted.
     */
    fun execute(query: BookingRoomHoldQuery): Boolean
}

/**
 * Property's room deactivation and room type change (B13): what keeps the room from leaving its type now. The caller
 * holds [LockBookingRoomUseCase] for the room first; null for a room Property does not know.
 */
fun interface ReadRoomWithdrawalUseCase {
    fun execute(
        accommodationId: String,
        roomId: String,
    ): RoomWithdrawalResult?
}

fun interface ReadBookingInHouseStayUseCase {
    /**
     * [reservationId] is a booking stay still IN_HOUSE: past its planned check-out it stays open, and so does its
     * guest's access, until the booking checks the room out (B4, REQ-05); a no-show, cancelled or checked-out one is not.
     */
    fun execute(
        accommodationId: String,
        reservationId: String,
    ): Boolean
}

fun interface ReadBookingOwnedStaysUseCase {
    /** The ids among [reservationIds] that a booking check-in created; only the booking checkout closes them (B4). */
    fun execute(
        accommodationId: String,
        reservationIds: Collection<String>,
    ): Set<String>
}
