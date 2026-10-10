package com.diid.stayflow.communication.adapter.outbound.crosscontext

import com.diid.stayflow.communication.application.port.outbound.CommunicationProperty
import com.diid.stayflow.communication.application.port.outbound.CommunicationPropertyContext
import com.diid.stayflow.property.application.port.inbound.ReadAccommodationContextUseCase
import com.diid.stayflow.property.application.port.inbound.ReadRoomContextUseCase

class PropertyCommunicationAdapter(
    private val properties: ReadAccommodationContextUseCase,
    private val rooms: ReadRoomContextUseCase,
) : CommunicationProperty {
    override fun read(accommodationId: String) =
        properties.execute(accommodationId)?.let {
            CommunicationPropertyContext(
                it.ownerId,
                it.deletedAt == null && it.status == "active",
            )
        }

    override fun roomActiveIn(
        roomId: String,
        accommodationId: String,
    ) = rooms.execute(roomId)?.let { it.accommodationId == accommodationId && it.isActive } == true
}
