package com.diid.stayflow.guest.adapter.outbound.crosscontext

import com.diid.stayflow.audit.application.command.AuditLinkCommand
import com.diid.stayflow.audit.application.command.RecordAuditEventCommand
import com.diid.stayflow.audit.application.port.inbound.RecordAuditEventUseCase
import com.diid.stayflow.guest.application.port.outbound.GuestAudit
import com.diid.stayflow.guest.application.port.outbound.GuestAuditEvent

class HotelGuestAuditAdapter(
    private val audit: RecordAuditEventUseCase,
) : GuestAudit {
    override fun record(event: GuestAuditEvent) {
        audit.execute(
            RecordAuditEventCommand(
                accommodationId = event.accommodationId,
                actionCode = event.actionCode,
                actorType = event.actorType,
                actorId = event.actorId,
                targetType = event.targetType,
                targetId = event.targetId,
                occurredAt = event.occurredAt,
                changes = event.changes,
                details = event.details,
                links = event.links.distinct().map { AuditLinkCommand(it.first, it.second) },
                deduplicationKey = event.deduplicationKey,
                reason = event.reason,
            ),
        )
    }
}
