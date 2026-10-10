package com.diid.stayflow.booking.application.result

import java.time.Instant

/**
 * A stay's room and the end of its guest's access window. [overstay]: the guest is still in house past the planned
 * check-out (REQ-05), so [expiresAt] is a lease renewed on every read and lasts until the booking checks the stay out.
 */
data class ReservationAccessResult(
    val roomId: String,
    val expiresAt: Instant,
    val startsAt: Instant? = null,
    /** When the desk checked this booking stay in; a guest token issued before it belongs to an earlier, reversed check-in. */
    val admittedAt: Instant? = null,
    val overstay: Boolean = false,
)
