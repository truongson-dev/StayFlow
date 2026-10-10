package com.diid.stayflow.property.application.port.outbound

import com.diid.stayflow.property.domain.model.PropertyActor
import java.time.Instant

fun interface PropertyCleaningTasks {
    /** Caller holds accommodation and room locks; replace obsolete cleaning work atomically with the status change. */
    fun reconcile(
        scope: String,
        roomId: String,
        targetStatus: String,
        actor: PropertyActor,
        reason: String,
    )
}

data class RoomStatusChangeFact(
    val accommodationId: String,
    val roomId: String,
    val fromStatusId: String,
    val toStatusId: String,
    val actor: PropertyActor,
    val reason: String,
    val occurredAt: Instant,
)

fun interface PropertyRoomStatusHistory {
    fun append(fact: RoomStatusChangeFact)
}
