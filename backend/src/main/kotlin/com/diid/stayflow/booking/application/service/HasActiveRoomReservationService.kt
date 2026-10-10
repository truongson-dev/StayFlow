package com.diid.stayflow.booking.application.service

import com.diid.stayflow.booking.application.port.inbound.HasActiveRoomReservationUseCase
import com.diid.stayflow.booking.domain.port.outbound.ReservationRepository
import java.time.Instant

class HasActiveRoomReservationService(
    private val repository: ReservationRepository,
) : HasActiveRoomReservationUseCase {
    override fun execute(
        roomId: String,
        now: Instant,
    ) = repository.hasActiveForRoom(roomId, now)
}
