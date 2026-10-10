package com.diid.stayflow.property.application.port.inbound
import com.diid.stayflow.property.application.result.RoomTypeFactResult

/** System read without an actor for pricing; returns active and inactive room types of one accommodation. */
interface ReadRoomTypeFactsUseCase {
    fun execute(accommodationId: String): List<RoomTypeFactResult>
}
