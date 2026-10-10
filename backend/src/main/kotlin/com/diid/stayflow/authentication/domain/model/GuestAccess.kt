package com.diid.stayflow.authentication.domain.model

import com.diid.stayflow.authentication.domain.exception.IdentityAuthenticationException
import java.time.Instant
import java.time.temporal.ChronoUnit

/**
 * Access derived from the current reservation; guests have neither passwords nor refresh sessions.
 * The supplied time is used to recheck reservation expiry alongside room and property availability.
 * [accommodationName] and [roomCode] belong to the reservation's own room, read again on every request,
 * so a room move shows the new room at once. [admittedAt] is when the desk checked a booking stay in. [overstay]: the
 * guest is still in house past the planned check-out and keeps access until the checkout (REQ-05). [nativePms]: StayFlow
 * itself is the hotel's PMS, so the guest is offered what needs its money (the shop); read again with the room.
 */
data class GuestAccess(
    val subject: Subject,
    val expiresAt: Instant,
    val roomActive: Boolean,
    val accommodationAvailable: Boolean,
    val accommodationName: String,
    val roomCode: String,
    val startsAt: Instant? = null,
    val admittedAt: Instant? = null,
    val overstay: Boolean = false,
    val nativePms: Boolean = true,
) {
    init {
        require(subject.type == SubjectType.GUEST) { "Guest access must reference a reservation" }
    }

    fun requireActive(now: Instant): GuestAccess {
        if (startsAt?.isAfter(now) == true || !roomActive || !accommodationAvailable) throw IdentityAuthenticationException()
        if (!expiresAt.isAfter(now)) throw IdentityAuthenticationException(IdentityAuthenticationException.STAY_ENDED)
        return this
    }

    /**
     * A token issued before the desk last checked this stay in (JWT `iat` has whole seconds) belongs to a check-in that was
     * reversed (OPERA Cloud Reverse Check In); it never opens the stay checked in again under the same reservation.
     */
    fun requireIssuedSinceAdmission(issuedAt: Instant?): GuestAccess {
        val admitted = admittedAt?.truncatedTo(ChronoUnit.SECONDS) ?: return this
        if (issuedAt == null || issuedAt.isBefore(admitted)) throw IdentityAuthenticationException()
        return this
    }

    /**
     * [requireActive] for a Guest token expiring at [tokenExpiresAt], the planned check-out it was issued for. Past it
     * only a guest still in house past the check-out ([overstay]) keeps access with it; for any other stay, an extended
     * one too, whose guest gets a new QR, the token's stay has ended (R6-web-22).
     */
    fun requireActive(
        now: Instant,
        tokenExpiresAt: Instant,
    ): GuestAccess {
        if (!tokenExpiresAt.isAfter(now) && !overstay) {
            throw IdentityAuthenticationException(IdentityAuthenticationException.STAY_ENDED)
        }
        return requireActive(now)
    }
}
