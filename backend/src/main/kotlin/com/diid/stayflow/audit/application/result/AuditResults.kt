package com.diid.stayflow.audit.application.result

import java.time.Instant

data class AuditLinkResult(
    val entityType: String,
    val entityId: String,
    val entityLabel: String?,
)

data class AuditEventResult(
    val id: String,
    val actionCode: String,
    val actorType: String,
    val actorId: String?,
    val targetType: String,
    val targetId: String,
    val occurredAt: Instant,
    val recordedAt: Instant,
    val changes: Map<String, Any?>,
    val details: Map<String, Any?>,
    val links: List<AuditLinkResult>,
    val reason: String?,
    val correlationId: String?,
    val actorName: String?,
)

data class AuditPageResult(
    val items: List<AuditEventResult>,
    val nextBeforeTime: Instant?,
    val nextBeforeId: String?,
)

data class AuditCatalogResult(
    val actions: List<String>,
    val firstRecordedAt: Instant?,
    val actors: List<AuditActorOptionResult> = emptyList(),
    val rooms: List<AuditRoomOptionResult> = emptyList(),
    val actorsTruncated: Boolean = false,
    val roomsTruncated: Boolean = false,
)

data class AuditActorOptionResult(
    val actorType: String,
    val actorId: String?,
    val actorName: String?,
)

data class AuditRoomOptionResult(
    val entityId: String,
    val entityLabel: String?,
)
