package com.diid.stayflow.booking.application.command

import java.time.Instant

data class ExtendReservationCommand(
    val accommodationId: String,
    val reservationId: String,
    val checkOut: Instant,
)

data class MoveReservationCommand(
    val accommodationId: String,
    val reservationId: String,
    val roomId: String,
    val reason: String,
    val rerate: Boolean = false,
)
