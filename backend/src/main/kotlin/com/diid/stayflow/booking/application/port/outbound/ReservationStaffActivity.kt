package com.diid.stayflow.booking.application.port.outbound

import com.diid.stayflow.booking.domain.model.ReservationActor
import java.time.Instant

fun interface ReservationStaffActivity {
    fun append(
        actor: ReservationActor,
        accommodationId: String,
        action: String,
        targetType: String,
        targetId: String,
        occurredAt: Instant,
        details: Map<String, String>,
    )
}
