package com.diid.stayflow.booking.application.result

import java.time.Instant

/**
 * B13: [held] when a live booking row (pending and assigned, or in house, overdue included) holds the room; else
 * [overflowAt] is the first instant from now on at which [roomTypeId] would be sold beyond its bookable rooms without it.
 */
data class RoomWithdrawalResult(
    val roomTypeId: String,
    val held: Boolean,
    val overflowAt: Instant?,
)
