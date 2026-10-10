package com.diid.stayflow.notification.application.command

import java.time.Instant

/** A guest asked to check out; Booking already resolved the on-shift staff who can check the stay out. */
data class EnqueueCheckoutRequestNotificationCommand(
    val accommodationId: String,
    val eventId: String,
    val staffIds: Set<String>,
    val title: String,
    val body: String,
    val expiresAt: Instant,
    /** bookingId, bookingCode and roomCodes; see the backend README. */
    val params: Map<String, Any> = emptyMap(),
)
