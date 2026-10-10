package com.diid.stayflow.booking.application.query

import java.time.Instant

/** A Guest QR stay of [roomId] over `[startsAt, expiresAt)`; [reservationId] is the stay itself when it already exists. */
data class BookingRoomHoldQuery(
    val accommodationId: String,
    val roomId: String,
    val startsAt: Instant,
    val expiresAt: Instant,
    val reservationId: String?,
)
