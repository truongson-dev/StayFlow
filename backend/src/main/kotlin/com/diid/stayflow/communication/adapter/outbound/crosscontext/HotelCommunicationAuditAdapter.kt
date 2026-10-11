package com.diid.stayflow.communication.adapter.outbound.crosscontext

import com.diid.stayflow.audit.application.command.AuditLinkCommand
import com.diid.stayflow.audit.application.command.RecordAuditEventCommand
import com.diid.stayflow.audit.application.port.inbound.RecordAuditEventUseCase
import com.diid.stayflow.communication.application.port.outbound.CommunicationAudit
import com.diid.stayflow.communication.application.port.outbound.CommunicationAuditEvent
import com.diid.stayflow.communication.domain.port.outbound.ChannelRepository

class HotelCommunicationAuditAdapter(
    private val audit: RecordAuditEventUseCase,
    private val channels: ChannelRepository,
) : CommunicationAudit {
    override fun record(event: CommunicationAuditEvent) {
        val channel = channels.findScoped(event.accommodationId, event.targetId)
        audit.execute(
            RecordAuditEventCommand(
                accommodationId = event.accommodationId,
                actionCode = event.action,
                actorType = event.actorType,
                actorId = event.actorId,
                targetType = event.targetType,
                targetId = event.targetId,
                occurredAt = event.occurredAt,
                changes =
                    event.changes.filterValues { value ->
                        val change = value as? Map<*, *>
                        change == null || !change.containsKey("before") || !change.containsKey("after") ||
                            change["before"] != change["after"]
                    },
                details = event.details,
                links = listOf(AuditLinkCommand(event.targetType, event.targetId, channel?.name)),
                reason = event.reason,
                deduplicationKey = event.deduplicationKey,
            ),
        )
    }
}
