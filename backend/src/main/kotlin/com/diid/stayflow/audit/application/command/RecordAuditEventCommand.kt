package com.diid.stayflow.audit.application.command

import java.time.Instant

data class AuditLinkCommand(
    val entityType: String,
    val entityId: String,
    val entityLabel: String? = null,
)

data class RecordAuditEventCommand(
    val accommodationId: String,
    val actionCode: String,
    val actorType: String,
    val actorId: String?,
    val targetType: String,
    val targetId: String,
    val occurredAt: Instant,
    val changes: Map<String, Any?> = emptyMap(),
    val details: Map<String, Any?> = emptyMap(),
    val links: List<AuditLinkCommand> = emptyList(),
    val reason: String? = null,
    val deduplicationKey: String? = null,
    val correlationId: String? = null,
)
