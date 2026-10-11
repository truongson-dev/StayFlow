package com.diid.stayflow.booking.application.service

import com.diid.stayflow.booking.domain.model.Reservation
import com.diid.stayflow.booking.domain.port.outbound.ReservationRepository
import com.diid.stayflow.booking.domain.exception.reservationConflict as conflict
import com.diid.stayflow.booking.domain.exception.reservationMissing as missing

class LockedReservationReader(
    private val repository: ReservationRepository,
    private val scopes: ReservationScopeReader,
) {
    fun read(
        accommodationId: String,
        reservationId: String,
        available: Boolean,
    ): Reservation {
        val initial = repository.find(reservationId) ?: missing()
        scopes.require(accommodationId, initial.roomId, lock = true, available = available)
        val current = repository.find(reservationId, lock = true) ?: missing()
        if (current.roomId != initial.roomId) conflict("Reservation room changed during the operation")
        return current
    }
}
