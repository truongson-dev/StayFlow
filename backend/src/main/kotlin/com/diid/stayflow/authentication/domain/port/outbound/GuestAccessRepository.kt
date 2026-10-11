package com.diid.stayflow.authentication.domain.port.outbound

import com.diid.stayflow.authentication.domain.model.GuestAccess
import com.diid.stayflow.authentication.domain.model.Subject

/**
 * Reads reservation, room and property data owned by accommodation.
 * Authentication uses this view without creating guest accounts or taking ownership of those records.
 */
interface GuestAccessRepository {
    fun find(
        reservationId: String,
        expectedAccommodationId: String? = null,
        lock: Boolean = false,
    ): GuestAccess?
}
