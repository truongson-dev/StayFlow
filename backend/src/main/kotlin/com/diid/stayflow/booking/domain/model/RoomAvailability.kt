package com.diid.stayflow.booking.domain.model

import java.time.Instant

/** Property's operational facts of a room; [statusCode] is READY, OCCUPIED, DIRTY or MAINTENANCE. */
data class BookableRoom(
    val roomId: String,
    val roomCode: String,
    val roomTypeId: String,
    val isActive: Boolean,
    val statusCode: String,
) {
    val maintenance get() = statusCode == MAINTENANCE
    val ready get() = statusCode == READY

    private companion object {
        const val READY = "READY"
        const val MAINTENANCE = "MAINTENANCE"
    }
}

data class BookableRoomType(
    val id: String,
    val code: String,
    val name: String,
    val maxAdult: Int,
    val maxChildren: Int,
    val isActive: Boolean,
)

/** Half-open interval `[from, to)`. */
data class StayInterval(
    val from: Instant,
    val to: Instant,
) {
    fun overlaps(other: StayInterval) = from.isBefore(other.to) && other.from.isBefore(to)
}

/**
 * A live booking row holding [roomId]: row PENDING or IN_HOUSE of a HOLD, CONFIRMED or CHECKED_IN booking. An in-house
 * row past its check-out (overdue) keeps the room open-ended until it is checked out, so it blocks every later stay.
 */
data class RoomClaim(
    val roomId: String,
    val bookingId: String,
    val bookingRoomId: String,
    val checkInAt: Instant,
    val checkOutAt: Instant,
    val inHouse: Boolean,
) {
    fun overdue(now: Instant) = inHouse && !now.isBefore(checkOutAt)

    fun blocks(
        interval: StayInterval,
        now: Instant,
    ): Boolean = checkInAt.isBefore(interval.to) && (overdue(now) || interval.from.isBefore(checkOutAt))
}

/** Reservation's access window; a null [startsAt] is a legacy stay open since its creation. */
data class StayWindow(
    val reservationId: String,
    val roomId: String,
    val startsAt: Instant?,
    val expiresAt: Instant,
) {
    /** RegisterReservation's rule: an empty window (`startsAt ≥ expiresAt`) holds nothing. */
    fun overlaps(interval: StayInterval): Boolean =
        expiresAt.isAfter(interval.from) && (startsAt == null || (startsAt.isBefore(interval.to) && startsAt.isBefore(expiresAt)))
}

enum class UnavailableReason {
    INACTIVE,
    MAINTENANCE,
    BOOKED,
    RESERVATION_STAY,
}

/** Contract 03 §3 "Phòng trống cho [in, out)". */
object AvailabilityRules {
    fun reasons(
        room: BookableRoom,
        interval: StayInterval,
        claims: List<RoomClaim>,
        stays: List<StayWindow>,
        now: Instant,
    ): List<UnavailableReason> =
        buildList {
            if (!room.isActive) add(UnavailableReason.INACTIVE)
            if (room.maintenance) add(UnavailableReason.MAINTENANCE)
            if (claims.any { it.roomId == room.roomId && it.blocks(interval, now) }) add(UnavailableReason.BOOKED)
            if (stays.any { it.roomId == room.roomId && it.overlaps(interval) }) add(UnavailableReason.RESERVATION_STAY)
        }
}

/**
 * A live booking row of a room type, assigned to a room or not, or a Guest QR stay no booking created on one of its
 * rooms; overdue in-house rows stay open-ended like [RoomClaim].
 */
data class RoomTypeClaim(
    val bookingRoomId: String,
    val checkInAt: Instant,
    val checkOutAt: Instant,
    val inHouse: Boolean,
)

/** Q16 fix: rows of a room type, assigned or not, never outnumber its bookable rooms at any instant of a stay. */
object RoomTypeCapacity {
    /** Most rows of [claims] holding the type at one instant of [interval]. */
    fun peak(
        claims: List<RoomTypeClaim>,
        interval: StayInterval,
        now: Instant,
    ): Int {
        var current = 0
        var peak = 0
        for ((_, delta) in points(claims, interval, now)) {
            current += delta
            peak = maxOf(peak, current)
        }
        return peak
    }

    /** The first instant of [interval] at which [claims] hold more rows than [capacity] rooms, or null when none. */
    fun firstOverflow(
        claims: List<RoomTypeClaim>,
        interval: StayInterval,
        now: Instant,
        capacity: Int,
    ): Instant? {
        var current = 0
        for ((at, delta) in points(claims, interval, now)) {
            current += delta
            if (current > capacity) return at
        }
        return null
    }

    private fun points(
        claims: List<RoomTypeClaim>,
        interval: StayInterval,
        now: Instant,
    ): List<Pair<Instant, Int>> {
        val events =
            claims.mapNotNull { claim ->
                val overdue = claim.inHouse && !now.isBefore(claim.checkOutAt)
                val start = maxOf(claim.checkInAt, interval.from)
                val end = if (overdue) interval.to else minOf(claim.checkOutAt, interval.to)
                if (start.isBefore(end)) start to end else null
            }
        // Ends sort before starts at the same instant: touching stays [a, b) and [b, c) share no instant.
        return events.flatMap { listOf(it.first to 1, it.second to -1) }.sortedWith(compareBy({ it.first }, { it.second }))
    }
}

/**
 * R5-20: a stretch of time a room is out of order (property MAINTENANCE, B57); [to] is null while it lasts. The tape
 * chart draws it as a block so nobody sells the room for those nights.
 */
data class RoomOutOfOrder(
    val roomId: String,
    val from: Instant,
    val to: Instant?,
)
