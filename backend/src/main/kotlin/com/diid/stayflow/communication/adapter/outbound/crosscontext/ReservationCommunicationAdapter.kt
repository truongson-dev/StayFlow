package com.diid.stayflow.communication.adapter.outbound.crosscontext

import com.diid.stayflow.booking.application.port.inbound.ReadReservationAccessUseCase
import com.diid.stayflow.communication.application.port.outbound.CommunicationGuestContext
import com.diid.stayflow.communication.application.port.outbound.CommunicationReservation

class ReservationCommunicationAdapter(
    private val reservations: ReadReservationAccessUseCase,
) : CommunicationReservation {
    override fun read(reservationId: String) =
        reservations.execute(reservationId)?.let { CommunicationGuestContext(it.roomId, it.expiresAt) }
}
