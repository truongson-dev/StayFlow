package com.diid.stayflow.booking.application.result

data class RoomTypeAvailabilityFact(
    val roomTypeId: String,
    val availableCount: Int,
)
