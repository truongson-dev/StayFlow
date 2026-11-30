package com.diid.stayflow.booking.domain.model

import java.time.Instant

/** A B39 room move of booking room [bookingRoomId] at [movedAt], read back from its `room_moved` history entry. */
data class RoomMove(
    val bookingRoomId: String,
    val fromRoomId: String,
    val fromRoomTypeId: String,
    val toRoomId: String,
    val toRoomTypeId: String,
    val movedAt: Instant,
)

/**
 * The part of a booking room's stay spent in [roomId] (null: no room assigned yet) over `[from, to)`. [movedOut] marks
 * a room the guest left by a room move: that room no longer holds the stay.
 */
data class RoomStaySpan(
    val roomId: String?,
    val roomTypeId: String,
    val from: Instant,
    val to: Instant,
    val movedOut: Boolean,
)

/**
 * B77: where and when [row] of [booking] actually stays, as OPERA's and Mews' room racks draw it. The stay starts at the
 * row's own check-in, else its expected arrival (the time it was reinstated, B79, else the booking's check-in), and ends
 * at its own check-out, else the booking's check-out. Each room move splits it: the room left ends at the move and the
 * next room starts there. Parts without length are left out.
 */
fun BookingRoom.roomSpans(
    booking: Booking,
    moves: List<RoomMove>,
): List<RoomStaySpan> {
    val start = checkedInAt ?: reinstatedAt ?: booking.checkInAt
    val end = maxOf(start, checkedOutAt ?: booking.checkOutAt)
    val own = moves.filter { it.bookingRoomId == id && it.movedAt.isAfter(start) && it.movedAt.isBefore(end) }.sortedBy { it.movedAt }
    if (own.isEmpty()) return listOf(RoomStaySpan(roomId, roomTypeId, start, end, false))
    val first = own.first()
    val spans = mutableListOf(RoomStaySpan(first.fromRoomId, first.fromRoomTypeId, start, first.movedAt, true))
    own.forEachIndexed { index, move ->
        val next = own.getOrNull(index + 1)
        spans +=
            if (next == null) {
                RoomStaySpan(roomId ?: move.toRoomId, roomTypeId, move.movedAt, end, false)
            } else {
                RoomStaySpan(move.toRoomId, move.toRoomTypeId, move.movedAt, next.movedAt, true)
            }
    }
    return spans.filter { it.to.isAfter(it.from) }
}
