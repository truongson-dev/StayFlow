package com.diid.stayflow.staff.domain.model

import com.diid.stayflow.staff.domain.exception.invalid
import java.time.Instant

data class StaffActivity(
    val id: String,
    val accommodationId: String,
    val staffId: String,
    val shiftId: String?,
    val action: String,
    val targetType: String,
    val targetId: String?,
    val details: Map<String, String>,
    val occurredAt: Instant,
) {
    init {
        if (action.isBlank() || action.length > 100 ||
            targetType !in setOf("STAFF", "ROOM", "RESERVATION", "CHANNEL", "ACCOMMODATION", "FLOOR", "ROOM_TYPE", "ROOM_STATUS")
        ) {
            invalid("Invalid activity target or action")
        }
    }
}
