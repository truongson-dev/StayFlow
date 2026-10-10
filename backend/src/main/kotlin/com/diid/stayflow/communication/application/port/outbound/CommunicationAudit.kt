package com.diid.stayflow.communication.application.port.outbound

import java.time.Instant

/** Business facts only; the caller owns the transaction. */
fun interface CommunicationAudit {
    fun record(event: CommunicationAuditEvent)
}

data class CommunicationAuditEvent(
    val accommodationId: String,
    val action: String,
    val actorType: String,
    val actorId: String?,
    val targetType: String,
    val targetId: String,
    val occurredAt: Instant,
    val changes: Map<String, Any?> = emptyMap(),
    val details: Map<String, Any?> = emptyMap(),
    val reason: String? = null,
    val deduplicationKey: String? = null,
)
