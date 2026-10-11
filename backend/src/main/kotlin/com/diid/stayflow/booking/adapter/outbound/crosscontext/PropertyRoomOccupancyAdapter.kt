package com.diid.stayflow.booking.adapter.outbound.crosscontext

import com.diid.stayflow.booking.application.port.outbound.ReservationRoomOccupancy
import com.diid.stayflow.property.application.port.inbound.EnsureRoomOccupiedUseCase
import com.diid.stayflow.property.application.port.inbound.ReadRoomContextUseCase

class PropertyRoomOccupancyAdapter(
    private val rooms: ReadRoomContextUseCase,
    private val occupy: EnsureRoomOccupiedUseCase,
) : ReservationRoomOccupancy {
    override fun accommodationId(roomId: String) = rooms.execute(roomId)?.accommodationId

    override fun occupy(
        accommodationId: String,
        roomId: String,
    ) = occupy.execute(accommodationId, roomId)
}
