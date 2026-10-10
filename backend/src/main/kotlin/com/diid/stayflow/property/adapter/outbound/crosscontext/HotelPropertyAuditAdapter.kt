package com.diid.stayflow.property.adapter.outbound.crosscontext

import com.diid.stayflow.audit.application.command.AuditLinkCommand
import com.diid.stayflow.audit.application.command.RecordAuditEventCommand
import com.diid.stayflow.audit.application.port.inbound.RecordAuditEventUseCase
import com.diid.stayflow.property.application.port.outbound.PropertyAudit
import com.diid.stayflow.property.application.port.outbound.PropertyAuditEvent

class HotelPropertyAuditAdapter(
    private val audit: RecordAuditEventUseCase,
) : PropertyAudit {
    override fun record(event: PropertyAuditEvent) {
        val label =
            listOfNotNull(event.details["code"] as? String, event.details["name"] as? String)
                .filter { it.isNotBlank() }
                .distinct()
                .joinToString(" · ")
                .ifBlank { null }
        audit.execute(
            RecordAuditEventCommand(
                accommodationId = event.accommodationId,
                actionCode = event.action,
                actorType = event.actorType,
                actorId = event.actorId,
                targetType = event.targetType,
                targetId = event.targetId,
                occurredAt = event.occurredAt,
                changes = event.changes,
                details = event.details,
                links = listOf(AuditLinkCommand(event.targetType, event.targetId, label)),
                reason = event.reason,
                deduplicationKey = event.deduplicationKey,
            ),
        )
    }
}
