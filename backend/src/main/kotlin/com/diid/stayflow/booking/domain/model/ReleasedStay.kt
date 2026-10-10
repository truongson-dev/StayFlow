package com.diid.stayflow.booking.domain.model

import java.time.Instant

/**
 * What a booking row keeps of a stay whose check-in was reversed: nothing. The row is a plain PENDING row again, so it has
 * no stay code, guest access window, occupancy or checkout marks, and it expires with the booking's check-out like every
 * other PENDING row. The aggregate decides this (see [Booking.releasedStay]); persistence only writes it.
 */
data class ReleasedStay(
    val accommodationId: String,
    val bookingRoomId: String,
    val expiresAt: Instant,
)
