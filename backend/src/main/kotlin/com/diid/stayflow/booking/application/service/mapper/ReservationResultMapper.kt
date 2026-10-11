package com.diid.stayflow.booking.application.service.mapper
import com.diid.stayflow.booking.application.result.ReservationResult
import com.diid.stayflow.booking.domain.model.Reservation

fun Reservation.toResult() = ReservationResult(id, roomId, expiresAt, startsAt, code)
