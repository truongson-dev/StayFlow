package com.diid.stayflow.property.domain.model

import java.time.Instant

data class RoomActivePeriod(
    val startedAt: Instant,
    val endedAt: Instant?,
)

data class RoomCapacityHistory(
    val knownFrom: Instant,
    val periods: List<RoomActivePeriod>,
)
