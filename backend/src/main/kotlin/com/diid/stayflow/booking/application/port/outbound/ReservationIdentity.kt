package com.diid.stayflow.booking.application.port.outbound

import com.diid.stayflow.booking.domain.model.ReservationActor

enum class ReservationCapability {
    READ,
    UPDATE_EXPIRY,
    GENERATE_QR,
}

interface ReservationIdentity {
    fun current(): ReservationActor
}

interface ReservationAuthorization {
    fun requireCapability(
        actor: ReservationActor,
        accommodationId: String,
        capability: ReservationCapability,
        lock: Boolean = false,
    )
}
