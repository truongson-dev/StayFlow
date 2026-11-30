package com.diid.stayflow.property.domain.service

import com.diid.stayflow.property.domain.exception.conflict
import com.diid.stayflow.property.domain.exception.invalid
import com.diid.stayflow.property.domain.model.Room
import com.diid.stayflow.property.domain.model.RoomStatus
import java.time.Instant

/** Manual housekeeping state never substitutes for occupancy or an external PMS. */
object RoomOperationalPolicy {
    fun reason(value: String): String =
        value.trim().also {
            if (it.isEmpty() || it.length > 500) {
                invalid("A reason of 1 to 500 characters is required", params = mapOf("field" to "reason"))
            }
        }

    fun requireNative(native: Boolean) {
        if (!native) conflict("Change room status in the connected PMS", "PROPERTY_PMS_STATUS_MANAGED")
    }

    fun change(
        room: Room,
        current: RoomStatus,
        target: RoomStatus,
        inHouse: Boolean,
        expectedUpdatedAt: Instant,
        now: Instant,
    ): Room {
        if (room.updatedAt != expectedUpdatedAt) conflict("Room changed; reload before updating", "PROPERTY_ROOM_STALE")
        if (target.code == "OCCUPIED" || current.code == "OCCUPIED" || inHouse) {
            conflict("Use check-in or checkout for an occupied room", "PROPERTY_ROOM_OCCUPANCY_MANAGED")
        }
        return room.mirrorStatus(current, target, now)
    }
}
