package com.diid.stayflow.booking.adapter.outbound.crosscontext

import com.diid.stayflow.booking.application.port.outbound.ReservationProperty
import com.diid.stayflow.booking.domain.model.ReservationAccommodation
import com.diid.stayflow.booking.domain.model.ReservationRoom
import com.diid.stayflow.property.application.port.inbound.ReadAccommodationContextUseCase
import com.diid.stayflow.property.application.port.inbound.ReadScopedRoomContextUseCase

class PropertyContextAdapter(
    private val accommodations: ReadAccommodationContextUseCase,
    private val rooms: ReadScopedRoomContextUseCase,
) : ReservationProperty {
    override fun accommodation(
        id: String,
        lock: Boolean,
    ) = accommodations.execute(id, lock)?.let {
        ReservationAccommodation(it.id, it.status == "active" && it.deletedAt == null, it.native)
    }

    override fun room(
        accommodationId: String,
        roomId: String,
        lock: Boolean,
    ) = rooms.execute(accommodationId, roomId, lock)?.let {
        ReservationRoom(it.id, it.accommodationId, it.isActive)
    }
}
