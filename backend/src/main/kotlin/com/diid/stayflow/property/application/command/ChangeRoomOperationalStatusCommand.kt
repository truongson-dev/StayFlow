package com.diid.stayflow.property.application.command

import com.diid.stayflow.property.domain.model.PropertyActor
import java.time.Instant

data class ChangeRoomOperationalStatusCommand(
    val actor: PropertyActor,
    val accommodationId: String,
    val roomId: String,
    val statusId: String,
    val expectedUpdatedAt: Instant,
    val reason: String,
)
