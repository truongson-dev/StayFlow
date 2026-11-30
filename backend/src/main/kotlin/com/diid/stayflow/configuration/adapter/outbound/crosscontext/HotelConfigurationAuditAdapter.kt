package com.diid.stayflow.configuration.adapter.outbound.crosscontext

import com.diid.stayflow.audit.application.command.RecordAuditEventCommand
import com.diid.stayflow.audit.application.port.inbound.RecordAuditEventUseCase
import com.diid.stayflow.configuration.application.port.outbound.ConfigurationAudit
import com.diid.stayflow.configuration.application.port.outbound.ConfigurationAuditEvent

class HotelConfigurationAuditAdapter(
    private val audit: RecordAuditEventUseCase,
) : ConfigurationAudit {
    override fun record(event: ConfigurationAuditEvent) {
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
                reason = event.reason,
                deduplicationKey = event.deduplicationKey,
            ),
        )
    }
}
