package com.diid.stayflow.booking.adapter.outbound.crosscontext

import com.diid.stayflow.booking.application.port.outbound.ReservationRoomRelease
import com.diid.stayflow.property.application.port.inbound.MarkRoomVacantUseCase
import com.diid.stayflow.booking.domain.exception.reservationConflict as conflict

class PropertyRoomReleaseAdapter(
    private val vacant: MarkRoomVacantUseCase,
) : ReservationRoomRelease {
    override fun markVacant(
        accommodationId: String,
        roomId: String,
    ) {
        if (!vacant.execute(accommodationId, roomId)) conflict("Room cannot be given back for a reversed check-in")
    }
}
