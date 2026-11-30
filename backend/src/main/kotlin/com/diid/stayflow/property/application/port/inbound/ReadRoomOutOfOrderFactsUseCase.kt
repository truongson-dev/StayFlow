package com.diid.stayflow.property.application.port.inbound

import com.diid.stayflow.property.application.query.RoomOutOfOrderFactsQuery
import com.diid.stayflow.property.application.result.RoomOutOfOrderFactResult

/**
 * System read for reporting (B57): the periods rooms of the accommodation spent in MAINTENANCE overlapping the query
 * window, open ones included. No actor; joins the caller's transaction.
 */
fun interface ReadRoomOutOfOrderFactsUseCase {
    fun execute(query: RoomOutOfOrderFactsQuery): List<RoomOutOfOrderFactResult>
}
