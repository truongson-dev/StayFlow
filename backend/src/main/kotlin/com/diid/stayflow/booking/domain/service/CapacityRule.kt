package com.diid.stayflow.booking.domain.service

import com.diid.stayflow.booking.domain.exception.conflict
import com.diid.stayflow.booking.domain.model.AgeGroup
import com.diid.stayflow.booking.domain.model.BookableRoomType

/** Q16/Q21: per room, ADULT ≤ `max_adult` and CHILD ≤ `max_children` of its room type. */
object CapacityRule {
    fun require(
        roomType: BookableRoomType,
        occupants: Collection<AgeGroup>,
        bookingRoomId: String,
    ) {
        val adults = occupants.count { it == AgeGroup.ADULT }
        val children = occupants.count { it == AgeGroup.CHILD }
        if (adults > roomType.maxAdult || children > roomType.maxChildren) {
            conflict(
                "Room capacity exceeded",
                "BOOKING_ROOM_CAPACITY_EXCEEDED",
                mapOf(
                    "bookingRoomId" to bookingRoomId,
                    "roomTypeId" to roomType.id,
                    "maxAdult" to roomType.maxAdult,
                    "maxChildren" to roomType.maxChildren,
                ),
            )
        }
    }
}
