package com.diid.stayflow.booking.application.port.outbound

import java.time.Instant

/** Business audit participates in the caller's transaction. No personal documents or credentials. */
fun interface BookingAudit {
    fun record(event: BookingAuditEvent)
}

data class BookingAuditEvent(
    val accommodationId: String,
    val actionCode: String,
    val actorType: String,
    val actorId: String?,
    val targetType: String,
    val targetId: String,
    val occurredAt: Instant,
    val changes: Map<String, Any?> = emptyMap(),
    val details: Map<String, Any?> = emptyMap(),
    val links: List<Pair<String, String>> = emptyList(),
    val deduplicationKey: String? = null,
)
