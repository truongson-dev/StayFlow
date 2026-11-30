package com.diid.stayflow.notification.application.command

import java.time.Instant

/**
 * A staff member checked a room in at the desk; their mobile app shows that stay's guest QR to hand to the guest.
 * It never carries the guest credential: the app issues the QR itself with the staff session.
 */
data class EnqueueGuestQrReadyNotificationCommand(
    val accommodationId: String,
    val eventId: String,
    val staffId: String,
    val title: String,
    val body: String,
    val expiresAt: Instant,
    /** reservationId, bookingId, roomCode and guestName; see the backend README. */
    val params: Map<String, Any> = emptyMap(),
)
