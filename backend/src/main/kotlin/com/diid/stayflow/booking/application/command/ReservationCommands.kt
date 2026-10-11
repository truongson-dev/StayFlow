package com.diid.stayflow.booking.application.command

import com.diid.stayflow.booking.domain.model.ReservationActor
import java.time.Instant

data class RegisterReservationCommand(
    val actor: ReservationActor,
    val accommodationId: String,
    val roomId: String,
    val expiresAt: Instant,
    val startsAt: Instant? = null,
)

data class CloseReservationCommand(
    val actor: ReservationActor,
    val accommodationId: String,
    val reservationId: String,
)

data class UpdateReservationExpiryCommand(
    val actor: ReservationActor,
    val accommodationId: String,
    val reservationId: String,
    val expiresAt: Instant,
)

data class GenerateReservationQrCommand(
    val actor: ReservationActor,
    val accommodationId: String,
    val reservationId: String,
)
