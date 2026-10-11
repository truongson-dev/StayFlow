package com.diid.stayflow.audit.adapter.inbound.web.mapper

import com.diid.stayflow.audit.adapter.inbound.web.response.AuditEventResponse
import com.diid.stayflow.audit.adapter.inbound.web.response.AuditLinkResponse
import com.diid.stayflow.audit.application.result.AuditEventResult

internal fun AuditEventResult.response() =
    AuditEventResponse(
        id,
        actionCode,
        actorType,
        actorId,
        targetType,
        targetId,
        occurredAt,
        recordedAt,
        changes,
        details,
        links.map { AuditLinkResponse(it.entityType, it.entityId, it.entityLabel) },
        reason,
        correlationId,
        actorName,
    )
