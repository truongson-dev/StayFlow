package com.diid.stayflow.booking.application.command

import java.time.Instant

data class RegisterBookingStayCommand(
    val accommodationId: String,
    val roomId: String,
    val startsAt: Instant?,
    val expiresAt: Instant,
    /** The booking's room row the stay activates; a booking never owns a stay created beside it (T11). */
    val reservationId: String,
)

data class CloseBookingStayCommand(
    val accommodationId: String,
    val reservationId: String,
    val closedAt: Instant,
)

data class MoveBookingStayCommand(
    val accommodationId: String,
    val reservationId: String,
    val roomId: String,
)

/** Reverse Check In of a booking's stay by the clerk [actorType]/[actorId]; [dirty] when the guest used the room. */
data class ReverseBookingStayCommand(
    val accommodationId: String,
    val reservationId: String,
    val dirty: Boolean,
    val actorType: String,
    val actorId: String,
)

data class ExtendBookingStayCommand(
    val accommodationId: String,
    val reservationId: String,
    val expiresAt: Instant,
)
