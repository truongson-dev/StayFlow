package com.diid.stayflow.pricing.application.port.outbound

import java.time.Instant

/** Business audit joins the caller's transaction; failure must not be swallowed. */
fun interface PricingAudit {
    fun record(event: PricingAuditEvent)
}

data class PricingAuditEvent(
    val accommodationId: String,
    val actionCode: String,
    val actorType: String,
    val actorId: String?,
    val targetType: String,
    val targetId: String,
    val occurredAt: Instant,
    val before: Map<String, Any?> = emptyMap(),
    val after: Map<String, Any?> = emptyMap(),
    val details: Map<String, Any?> = emptyMap(),
    val links: Map<String, String> = emptyMap(),
    val reason: String? = null,
    val deduplicationKey: String? = null,
)
