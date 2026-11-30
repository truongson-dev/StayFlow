package com.diid.stayflow.booking.domain.model

import com.diid.stayflow.booking.domain.exception.conflict
import java.time.Instant

/**
 * A stay the desk checked a guest group into, whoever the accommodation's PMS is: a [ManagedReservation] StayFlow prices
 * and bills ([StayKind.BOOKING], [StayKind.WALK_IN]), or an [ExternalStay] whose money the external PMS keeps.
 */
sealed interface AdmittedStay {
    val id: String
    val accommodationId: String
    val bookingId: String?
    val roomId: String
    val roomTypeId: String
    val ratePlan: RatePlan?
    val status: BookingRoomStatus
    val checkedInAt: Instant
    val checkedOutAt: Instant?
    val code: String
    val expiresAt: Instant

    /** The room price StayFlow keeps; null when an external PMS keeps it. */
    val price: StayPrice?

    fun requireInHouse() {
        if (status != BookingRoomStatus.IN_HOUSE) conflict("Reservation is not in house", "RESERVATION_NOT_IN_HOUSE")
    }
}

/**
 * A [StayKind.EXTERNAL] stay: a group the desk admitted at an external PMS hotel (decision T11). Only the room, its
 * guests and their QR are kept, never a booking, rate plan, price or folio. It stays in house past [expiresAt] until
 * the desk checks it out or the PMS reports the room dirty; both finalize its checkout, which checks it out.
 */
data class ExternalStay(
    override val id: String,
    override val accommodationId: String,
    override val roomId: String,
    override val roomTypeId: String,
    override val status: BookingRoomStatus,
    override val checkedInAt: Instant,
    override val checkedOutAt: Instant?,
    override val code: String,
    override val expiresAt: Instant,
) : AdmittedStay {
    override val bookingId: String? get() = null
    override val ratePlan: RatePlan? get() = null
    override val price: StayPrice? get() = null
}
