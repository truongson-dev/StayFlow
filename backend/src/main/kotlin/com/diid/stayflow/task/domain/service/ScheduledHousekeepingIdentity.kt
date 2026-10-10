package com.diid.stayflow.task.domain.service

import java.time.LocalDate
import java.util.UUID

/** Reuses the task primary key for one room visit per stay and local service day, including cancelled visits. */
object ScheduledHousekeepingIdentity {
    fun taskId(
        accommodationId: String,
        reservationId: String,
        roomId: String,
        date: LocalDate,
    ): String {
        val parts = listOf("scheduled_housekeeping", accommodationId, reservationId, roomId, date.toString())
        val key = parts.joinToString("") { "${it.length}:$it" }
        return UUID.nameUUIDFromBytes(key.toByteArray(Charsets.UTF_8)).toString()
    }
}
