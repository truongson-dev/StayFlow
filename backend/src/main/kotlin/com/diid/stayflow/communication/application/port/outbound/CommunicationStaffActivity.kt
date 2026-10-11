package com.diid.stayflow.communication.application.port.outbound

import com.diid.stayflow.communication.domain.model.CommunicationActor
import java.time.Instant

fun interface CommunicationStaffActivity {
    fun append(
        actor: CommunicationActor,
        accommodationId: String,
        action: String,
        channelId: String,
        occurredAt: Instant,
    )

    fun appendChange(
        actor: CommunicationActor,
        accommodationId: String,
        action: String,
        channelId: String,
        occurredAt: Instant,
        changes: Map<String, Any?>,
    ) {
        append(actor, accommodationId, action, channelId, occurredAt)
    }
}
