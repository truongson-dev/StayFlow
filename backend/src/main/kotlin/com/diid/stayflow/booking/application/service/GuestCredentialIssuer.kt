package com.diid.stayflow.booking.application.service

import com.diid.stayflow.booking.application.port.outbound.GuestAccessTokens
import com.diid.stayflow.booking.application.port.outbound.GuestEntryLinks
import com.diid.stayflow.booking.application.port.outbound.ReservationBookings
import com.diid.stayflow.booking.application.result.GuestCredentialResult
import com.diid.stayflow.booking.domain.model.Reservation
import java.time.Instant

/**
 * Issues the guest QR of a stay, valid until its planned check-out; a booking stay still in house past it gets one for
 * the overstay lease (CO-05), and its access then lasts until the booking checks it out.
 */
class GuestCredentialIssuer(
    private val tokens: GuestAccessTokens,
    private val links: GuestEntryLinks,
    private val bookings: ReservationBookings,
) {
    fun issue(
        reservation: Reservation,
        accommodationId: String,
        now: Instant,
    ): GuestCredentialResult {
        val inHouse = reservation.overdue(now) && bookings.inHouse(accommodationId, reservation.id)
        val expiry = reservation.guestAccessExpiry(now, inHouse)
        val token = tokens.issue(reservation.id, accommodationId, now, expiry, reservation.startsAt ?: now)
        return GuestCredentialResult(token, expiry, links.access(token), reservation.id)
    }
}
