package com.diid.stayflow.booking.application.result

import java.time.Instant

data class ReservationResult(
    val id: String,
    val roomId: String,
    val expiresAt: Instant,
    val startsAt: Instant? = null,
    val code: String,
)

data class GuestCredentialResult(
    val accessToken: String,
    val expiresAt: Instant,
    val guestUrl: String,
    val reservationId: String,
)

/** Public link and QR PNG of an accommodation's pre-check-in page; it carries no secret. */
data class GuestDeclarationLinkResult(
    val url: String,
)

data class RegisteredReservationResult(
    val reservation: ReservationResult,
    val guestCredential: GuestCredentialResult,
)

enum class ReservationOperationFailureKind {
    INVALID_INPUT,
    NOT_FOUND,
    FORBIDDEN,
    UNAUTHENTICATED,
    CONFLICT,
    UNAVAILABLE,
}

class ReservationOperationException(
    val code: String,
    val kind: ReservationOperationFailureKind,
    message: String,
    val params: Map<String, Any> = emptyMap(),
) : RuntimeException(message)

/** A stay's access window; [startsAt] null is a legacy stay open since its creation. */
data class RoomStayWindowResult(
    val reservationId: String,
    val roomId: String,
    val startsAt: Instant?,
    val expiresAt: Instant,
)
