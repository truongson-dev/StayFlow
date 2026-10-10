package com.diid.stayflow.property.domain.model

import java.time.Instant

/**
 * B57: a stretch of time a room spent in the MAINTENANCE status (out of order), kept so reports can leave its
 * room-nights out of the rooms available for sale. [endedAt] is null while the room is still out of order.
 */
data class RoomOutOfOrderPeriod(
    val roomId: String,
    val startedAt: Instant,
    val endedAt: Instant?,
)
