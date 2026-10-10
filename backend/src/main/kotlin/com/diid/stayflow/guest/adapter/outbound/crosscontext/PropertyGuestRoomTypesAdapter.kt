package com.diid.stayflow.guest.adapter.outbound.crosscontext

import com.diid.stayflow.guest.application.port.outbound.GuestRoomType
import com.diid.stayflow.guest.application.port.outbound.GuestRoomTypes
import com.diid.stayflow.property.application.port.inbound.ReadRoomTypeFactsUseCase

class PropertyGuestRoomTypesAdapter(
    private val types: ReadRoomTypeFactsUseCase,
) : GuestRoomTypes {
    override fun list(accommodationId: String): List<GuestRoomType> =
        types.execute(accommodationId).filter { it.isActive }.map {
            GuestRoomType(it.id, it.name, it.maxAdult, it.maxChildren)
        }
}
