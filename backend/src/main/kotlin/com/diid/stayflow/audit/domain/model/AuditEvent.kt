package com.diid.stayflow.audit.domain.model

import java.time.Instant

data class AuditLink(
    val entityType: String,
    val entityId: String,
    val entityLabel: String? = null,
)

data class AuditEvent(
    val id: String,
    val accommodationId: String,
    val actionCode: String,
    val actorType: String,
    val actorId: String?,
    val targetType: String,
    val targetId: String,
    val occurredAt: Instant,
    val recordedAt: Instant,
    val changes: Map<String, Any?>,
    val details: Map<String, Any?>,
    val links: List<AuditLink>,
    val reason: String?,
    val deduplicationKey: String,
    val correlationId: String?,
    val actorName: String? = null,
)

data class AuditFilter(
    val accommodationId: String,
    val from: Instant,
    val to: Instant,
    val actions: List<String>,
    val actorType: String?,
    val actorId: String?,
    val entityType: String?,
    val entityId: String?,
    val search: String?,
    val beforeTime: Instant?,
    val beforeId: String?,
    val size: Int,
    val searchActions: List<String> = emptyList(),
)

data class AuditActorOption(
    val actorType: String,
    val actorId: String?,
    val actorName: String?,
)

data class AuditRoomOption(
    val entityId: String,
    val entityLabel: String?,
)
