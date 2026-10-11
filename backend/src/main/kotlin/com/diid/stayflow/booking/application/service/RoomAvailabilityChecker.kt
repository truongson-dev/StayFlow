package com.diid.stayflow.booking.application.service

import com.diid.stayflow.booking.application.port.outbound.BookingLocks
import com.diid.stayflow.booking.application.port.outbound.BookingRoomCatalog
import com.diid.stayflow.booking.application.port.outbound.BookingStayWindows
import com.diid.stayflow.booking.domain.exception.conflict
import com.diid.stayflow.booking.domain.model.AvailabilityRules
import com.diid.stayflow.booking.domain.model.BookableRoom
import com.diid.stayflow.booking.domain.model.RoomTypeCapacity
import com.diid.stayflow.booking.domain.model.RoomTypeClaim
import com.diid.stayflow.booking.domain.model.StayInterval
import com.diid.stayflow.booking.domain.model.UnavailableReason
import com.diid.stayflow.booking.domain.port.outbound.BookingRepository
import java.time.Instant

data class RoomVerdict(
    val room: BookableRoom,
    val reasons: List<UnavailableReason>,
) {
    val available get() = reasons.isEmpty()
}

/**
 * Contract 03 §3 availability of `[in, out)`: no live booking row, no reservation stay, active and not in maintenance.
 * Writers call [lock] first, inside their transaction, so check and write are atomic per room and per room type.
 */
class RoomAvailabilityChecker(
    private val bookings: BookingRepository,
    private val stays: BookingStayWindows,
    private val locks: BookingLocks,
    private val catalog: BookingRoomCatalog,
) {
    /**
     * `pg_advisory_xact_lock` per room and per room type, all keys in one sorted order so concurrent writers never
     * deadlock.
     */
    fun lock(
        accommodationId: String,
        roomIds: Collection<String>,
        roomTypeIds: Collection<String> = emptyList(),
    ) {
        (roomIds.map { "$ROOM_LOCK$it" } + roomTypeIds.map { "$TYPE_LOCK$it" })
            .toSortedSet()
            .forEach { locks.acquire(accommodationId, it) }
    }

    /**
     * Q16: live rows of a room type, assigned or not, never outnumber its bookable rooms (active, not in
     * maintenance). [demand] counts the caller's rows per type over all of [interval]; the peak of every other live
     * row and of every Guest QR stay on a bookable room of the type (B3) is added. `BOOKING_ROOM_NOT_AVAILABLE` with
     * `params.roomTypeId`. Call after [lock] with the same types.
     */
    fun requireTypeCapacity(
        scope: BookingScope,
        interval: StayInterval,
        demand: Map<String, Int>,
        excludeBookingId: String? = null,
        excludeReservationId: String? = null,
    ) {
        if (demand.isEmpty()) return
        val rooms = catalog.rooms(scope.id, null)
        for ((typeId, count) in demand.toSortedMap()) {
            val available = freeRooms(scope, typeId, interval, rooms, excludeBookingId, excludeReservationId)
            if (count > available) {
                conflict(
                    "Room type is sold out for the stay",
                    "BOOKING_ROOM_NOT_AVAILABLE",
                    mapOf("roomTypeId" to typeId, "available" to maxOf(0, available)),
                )
            }
        }
    }

    /**
     * Bookable rooms of [typeId] left at the busiest instant of [interval]: live booking rows, then Guest QR stays no
     * booking created ([excludeReservationId] aside); booking-owned stays already count through their row.
     */
    fun freeRooms(
        scope: BookingScope,
        typeId: String,
        interval: StayInterval,
        rooms: List<BookableRoom>,
        excludeBookingId: String?,
        excludeReservationId: String?,
    ): Int {
        val bookable = bookable(rooms, typeId)
        return bookable.size -
            RoomTypeCapacity.peak(load(scope, typeId, interval, bookable, excludeBookingId, excludeReservationId), interval, scope.now)
    }

    /**
     * B13: the first instant from now on at which [typeId] would hold more rows than its bookable rooms once [roomId]
     * leaves it (deactivated or moved to another type); null when the room takes no sellable room or nothing overflows.
     * Guest QR stays on [roomId] leave with it. Call after [lock] of the room and the type.
     */
    fun overflowWithout(
        scope: BookingScope,
        typeId: String,
        roomId: String,
        rooms: List<BookableRoom>,
    ): Instant? {
        val bookable = bookable(rooms, typeId)
        if (roomId !in bookable) return null
        val rest = bookable - roomId
        val interval = StayInterval(scope.now, OPEN_END)
        return RoomTypeCapacity.firstOverflow(load(scope, typeId, interval, rest, null, null), interval, scope.now, rest.size)
    }

    private fun bookable(
        rooms: List<BookableRoom>,
        typeId: String,
    ) = rooms.filter { it.roomTypeId == typeId && it.isActive && !it.maintenance }.map { it.roomId }.toSet()

    /** Live booking rows of the type, then Guest QR stays no booking created on its [bookable] rooms. */
    private fun load(
        scope: BookingScope,
        typeId: String,
        interval: StayInterval,
        bookable: Set<String>,
        excludeBookingId: String?,
        excludeReservationId: String?,
    ): List<RoomTypeClaim> {
        val claims =
            bookings
                .typeClaims(scope.id, typeId, interval.from, interval.to, excludeBookingId, scope.now)
                .filter { it.bookingRoomId != excludeReservationId }
        val windows =
            if (bookable.isEmpty()) {
                emptyList()
            } else {
                stays.overlapping(scope.id, bookable, interval.from, interval.to).filter { it.reservationId != excludeReservationId }
            }
        val owned = bookings.ownedStays(scope.id, windows.map { it.reservationId })
        val foreign =
            windows
                .filter { it.reservationId !in owned && it.overlaps(interval) }
                .map { RoomTypeClaim(it.reservationId, it.startsAt ?: interval.from, it.expiresAt, inHouse = false) }
        return claims + foreign
    }

    /**
     * [excludeBookingId] leaves out the edited booking's own rows; [excludeReservationIds] its own stays (part 2:
     * extending a checked-in booking).
     */
    fun evaluate(
        scope: BookingScope,
        interval: StayInterval,
        rooms: List<BookableRoom>,
        excludeBookingId: String? = null,
        excludeReservationIds: Set<String> = emptySet(),
    ): List<RoomVerdict> {
        if (rooms.isEmpty()) return emptyList()
        val ids = rooms.map { it.roomId }.toSet()
        val claims =
            bookings
                .claims(scope.id, ids, interval.from, interval.to, excludeBookingId, scope.now)
                .filter { it.bookingRoomId !in excludeReservationIds }
        val windows = stays.overlapping(scope.id, ids, interval.from, interval.to).filter { it.reservationId !in excludeReservationIds }
        return rooms.map { RoomVerdict(it, AvailabilityRules.reasons(it, interval, claims, windows, scope.now)) }
    }

    /**
     * `BOOKING_ROOM_NOT_AVAILABLE` (`params.roomId`, `params.reasons`); with [requireReady] also `BOOKING_ROOM_NOT_READY`.
     * Error params stay flat, so `reasons` is a comma-separated list of [UnavailableReason] names, e.g. `BOOKED,MAINTENANCE`.
     */
    fun requireAvailable(
        scope: BookingScope,
        interval: StayInterval,
        rooms: List<BookableRoom>,
        excludeBookingId: String? = null,
        excludeReservationIds: Set<String> = emptySet(),
        requireReady: Boolean = false,
    ) {
        for (verdict in evaluate(scope, interval, rooms, excludeBookingId, excludeReservationIds)) {
            if (!verdict.available) {
                conflict(
                    "Room is not available for the stay",
                    "BOOKING_ROOM_NOT_AVAILABLE",
                    mapOf("roomId" to verdict.room.roomId, "reasons" to verdict.reasons.joinToString(",") { it.name }),
                )
            }
            if (requireReady && !verdict.room.ready) {
                conflict(
                    "Room is not ready for check-in",
                    "BOOKING_ROOM_NOT_READY",
                    mapOf("roomId" to verdict.room.roomId, "statusCode" to verdict.room.statusCode),
                )
            }
        }
    }

    companion object {
        private const val ROOM_LOCK = "booking:room:"
        private const val TYPE_LOCK = "booking:room-type:"

        /** "From now on": far past any stay, still a valid PostgreSQL timestamp. */
        val OPEN_END: Instant = Instant.parse("9999-01-01T00:00:00Z")
    }
}
