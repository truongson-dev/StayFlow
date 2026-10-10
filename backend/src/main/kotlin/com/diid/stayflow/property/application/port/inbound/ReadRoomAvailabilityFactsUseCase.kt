package com.diid.stayflow.property.application.port.inbound
import com.diid.stayflow.property.application.query.RoomAvailabilityFactsQuery
import com.diid.stayflow.property.application.result.RoomAvailabilityFactResult

/** System read without an actor; joins the caller's transaction and never returns rooms of another accommodation. */
interface ReadRoomAvailabilityFactsUseCase {
    fun execute(query: RoomAvailabilityFactsQuery): List<RoomAvailabilityFactResult>
}
