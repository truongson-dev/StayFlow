package com.diid.stayflow.booking.application.service

import com.diid.stayflow.booking.application.port.outbound.ReservationProperty
import com.diid.stayflow.booking.domain.model.Reservation
import com.diid.stayflow.booking.domain.service.ReservationPolicy

class ReservationScopeReader(
    private val properties: ReservationProperty,
    private val policy: ReservationPolicy,
) {
    fun require(
        accommodationId: String,
        roomId: String,
        lock: Boolean,
        available: Boolean,
        manualStay: Boolean = false,
    ) {
        // Preserve the cross-context order: accommodation, then room. Reservation is locked by the caller afterwards.
        val accommodation = properties.accommodation(accommodationId, lock)
        val room = properties.room(accommodationId, roomId, lock)
        if (available) {
            policy.requireAvailable(accommodationId, accommodation, room)
        } else {
            policy.requireScope(accommodationId, accommodation, room)
        }
        if (manualStay) policy.requireManualStayAllowed(accommodation)
    }
}
