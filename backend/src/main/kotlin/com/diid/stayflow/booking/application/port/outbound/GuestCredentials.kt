package com.diid.stayflow.booking.application.port.outbound

import java.time.Instant

interface GuestAccessTokens {
    fun issue(
        reservationId: String,
        accommodationId: String,
        issuedAt: Instant,
        expiresAt: Instant,
        startsAt: Instant = issuedAt,
    ): String
}

/** Configured entry URLs only; clients render their own QR images. */
interface GuestEntryLinks {
    fun access(accessToken: String): String

    fun declaration(accommodationId: String): String
}

class GuestCredentialUnavailable : RuntimeException("Guest credentials are unavailable")
