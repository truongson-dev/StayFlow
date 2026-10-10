package com.diid.stayflow.finance.adapter.outbound.crosscontext

import com.diid.stayflow.audit.application.command.AuditLinkCommand
import com.diid.stayflow.audit.application.command.RecordAuditEventCommand
import com.diid.stayflow.audit.application.port.inbound.RecordAuditEventUseCase
import com.diid.stayflow.finance.application.port.outbound.FinanceAudit
import com.diid.stayflow.finance.application.port.outbound.FinanceAuditEvent

class HotelFinanceAuditAdapter(
    private val audit: RecordAuditEventUseCase,
) : FinanceAudit {
    override fun record(event: FinanceAuditEvent) {
        val snapshot = event.before + event.after
        val targetLabel =
            listOfNotNull(snapshot["code"] as? String, snapshot["name"] as? String)
                .distinct()
                .joinToString(" · ")
                .ifBlank { snapshot["businessDate"] as? String }
        val changes =
            (event.before.keys + event.after.keys)
                .filter { event.before[it] != event.after[it] }
                .associateWith { mapOf("before" to event.before[it], "after" to event.after[it]) }
        audit.execute(
            RecordAuditEventCommand(
                accommodationId = event.accommodationId,
                actionCode = event.actionCode,
                actorType = event.actorType,
                actorId = event.actorId,
                targetType = event.targetType,
                targetId = event.targetId,
                occurredAt = event.occurredAt,
                changes = changes,
                details = event.details,
                links =
                    event.links.map { AuditLinkCommand(it.key, it.value) } +
                        listOfNotNull(targetLabel?.let { AuditLinkCommand(event.targetType, event.targetId, it) }),
                reason = event.reason,
                deduplicationKey = event.deduplicationKey,
            ),
        )
    }
}
