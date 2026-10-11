package com.diid.stayflow.property.application.port.outbound

import com.diid.stayflow.property.domain.model.PropertyActor
import java.time.Instant

fun interface PropertyStaffActivity {
    fun append(
        actor: PropertyActor,
        accommodationId: String,
        action: String,
        targetType: String,
        targetId: String,
        occurredAt: Instant,
        details: Map<String, String>,
    )
}
