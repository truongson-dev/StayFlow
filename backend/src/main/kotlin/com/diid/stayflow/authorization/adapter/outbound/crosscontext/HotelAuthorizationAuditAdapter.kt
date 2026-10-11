package com.diid.stayflow.authorization.adapter.outbound.crosscontext

import com.diid.stayflow.audit.application.command.AuditLinkCommand
import com.diid.stayflow.audit.application.command.RecordAuditEventCommand
import com.diid.stayflow.audit.application.port.inbound.RecordAuditEventUseCase
import com.diid.stayflow.authentication.application.port.inbound.ReadActorContextUseCase
import com.diid.stayflow.authentication.application.query.ReadActorContextQuery
import com.diid.stayflow.authorization.application.port.outbound.AuthorizationAudit
import com.diid.stayflow.authorization.application.port.outbound.AuthorizationAuditEvent

class HotelAuthorizationAuditAdapter(
    private val audit: RecordAuditEventUseCase,
    private val actors: ReadActorContextUseCase,
) : AuthorizationAudit {
    override fun record(event: AuthorizationAuditEvent) {
        val staffId = if (event.targetType == "staff") event.targetId else event.details["staffId"] as? String
        val staffName = staffId?.let { actors.execute(ReadActorContextQuery("STAFF", it, event.accommodationId))?.name }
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
                details = event.details + (staffName?.let { mapOf("staffName" to it) } ?: emptyMap()),
                links = listOfNotNull(staffId?.let { AuditLinkCommand("staff", it, staffName) }),
                reason = event.reason,
                deduplicationKey = event.deduplicationKey,
            ),
        )
    }
}
