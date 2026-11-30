package com.diid.stayflow.authentication.domain.model

import java.time.Instant

/** A verified reservation ID; its current accommodation is resolved from Booking before authorization. */
data class GuestAccessGrant(
    val reservationId: String,
    override val expiresAt: Instant,
    val expectedAccommodationId: String? = null,
    val issuedAt: Instant? = null,
) : VerifiedAccessGrant {
    init {
        require(reservationId.isNotBlank())
        require(expectedAccommodationId == null || expectedAccommodationId.isNotBlank())
    }
}
