package com.diid.stayflow.property.domain.model

import java.time.Instant

/**
 * Booking's facts when a room leaves its type, deactivated or moved (B13): [held] when a live booking row holds the
 * room, else [overflowAt] is the first instant from now on at which [roomTypeId] would be sold beyond its rooms.
 */
data class RoomWithdrawal(
    val roomTypeId: String,
    val held: Boolean,
    val overflowAt: Instant?,
)
