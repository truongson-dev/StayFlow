package com.diid.stayflow.booking.application.port.outbound

import java.time.Instant

/** Booking's hold on rooms (decisions B3, B4); every call joins the reservation transaction. */
interface ReservationBookings {
    /**
     * Booking's per-room lock. A booking check-in takes it before reservation locks the accommodation and room, so a
     * Guest QR write takes it first too, before any row lock.
     */
    fun lockRoom(
        accommodationId: String,
        roomId: String,
    )

    /** A live booking row holds the room over `[startsAt, expiresAt)`, or its room type has no room left for the stay. */
    fun holdsRoom(
        accommodationId: String,
        roomId: String,
        startsAt: Instant,
        expiresAt: Instant,
        reservationId: String?,
    ): Boolean

    /** The ids among [reservationIds] a booking check-in created; only the booking checkout closes them. */
    fun ownedStays(
        accommodationId: String,
        reservationIds: Collection<String>,
    ): Set<String>

    /**
     * [reservationId] is a booking stay, a native walk-in or an external PMS hotel's admitted group still checked in: past
     * its planned check-out its guest stays in house (REQ-05).
     */
    fun inHouse(
        accommodationId: String,
        reservationId: String,
    ): Boolean
}
