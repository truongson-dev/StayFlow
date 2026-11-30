package com.diid.stayflow.audit.adapter.inbound.web.response

import java.time.Instant

data class AuditPageResponse(
    val items: List<AuditEventResponse>,
    val nextBeforeTime: Instant?,
    val nextBeforeId: String?,
)

data class AuditCatalogResponse(
    val actions: List<String>,
    val firstRecordedAt: Instant?,
    val actors: List<AuditActorOptionResponse>,
    val rooms: List<AuditRoomOptionResponse>,
    val actorsTruncated: Boolean,
    val roomsTruncated: Boolean,
)

data class AuditLinkResponse(
    val entityType: String,
    val entityId: String,
    val entityLabel: String?,
)

data class AuditEventResponse(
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
    val links: List<AuditLinkResponse>,
    val reason: String?,
    val correlationId: String?,
    val actorName: String?,
)

data class AuditActorOptionResponse(
    val actorType: String,
    val actorId: String?,
    val actorName: String?,
)

data class AuditRoomOptionResponse(
    val entityId: String,
    val entityLabel: String?,
)
