package com.diid.stayflow.notification.application.command

import java.time.Instant

/** A staff member's shift ends soon while they still hold unfinished tasks; Task already counted them. */
data class EnqueueWorkShiftEndingNotificationCommand(
    val accommodationId: String,
    val eventId: String,
    val staffId: String,
    val title: String,
    val body: String,
    /** When the shift is due to end; the warning is useless afterwards. */
    val expiresAt: Instant,
    /** expectedEndAt and heldTaskCount; see the backend README. */
    val params: Map<String, Any> = emptyMap(),
)
