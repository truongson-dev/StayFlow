package com.diid.stayflow.booking.application.service

import com.diid.stayflow.booking.application.port.outbound.GuestQrNotice
import com.diid.stayflow.booking.application.port.outbound.StayCredential
import java.time.Duration

/**
 * The guest QR hand-over a check-in raises: only for the staff member who checked the room in (an owner has no staff
 * inbox). It names the stay, never its credential. It is due at the desk now, so it lapses after [WINDOW] or when the
 * stay ends, whichever comes first. The event id carries the check-in instant, so checking the same booking room in
 * again after a Reverse Check In hands a new QR over instead of deduplicating against the withdrawn one.
 */
object GuestQrHandOver {
    val WINDOW: Duration = Duration.ofHours(12)

    fun notice(
        scope: BookingScope,
        bookingId: String?,
        credential: StayCredential,
        roomCode: String,
        guestName: String?,
    ): GuestQrNotice? {
        val actor = scope.actor?.takeIf { it.staff } ?: return null
        return GuestQrNotice(
            scope.id,
            "guest-qr:${credential.reservationId}:${scope.now.toEpochMilli()}",
            actor.id,
            credential.reservationId,
            bookingId,
            roomCode,
            guestName?.trim()?.takeIf { it.isNotEmpty() },
            minOf(credential.expiresAt, scope.now.plus(WINDOW)),
        )
    }
}
