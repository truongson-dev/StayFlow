package com.diid.stayflow.communication.adapter.outbound.crosscontext

import com.diid.stayflow.communication.application.port.outbound.CommunicationAudit
import com.diid.stayflow.communication.application.port.outbound.CommunicationAuditEvent
import com.diid.stayflow.communication.application.port.outbound.CommunicationStaffActivity
import com.diid.stayflow.communication.domain.exception.CommunicationFailure
import com.diid.stayflow.communication.domain.exception.CommunicationFailureKind
import com.diid.stayflow.communication.domain.model.CommunicationActor
import com.diid.stayflow.communication.domain.model.CommunicationActorKind
import com.diid.stayflow.staff.application.command.AppendStaffActivityCommand
import com.diid.stayflow.staff.application.port.inbound.AppendStaffActivityUseCase
import com.diid.stayflow.staff.application.result.StaffContextException
import java.time.Instant

class StaffCommunicationActivityAdapter(
    private val activities: AppendStaffActivityUseCase,
    private val audit: CommunicationAudit,
) : CommunicationStaffActivity {
    override fun append(
        actor: CommunicationActor,
        accommodationId: String,
        action: String,
        channelId: String,
        occurredAt: Instant,
    ) = appendChange(actor, accommodationId, action, channelId, occurredAt, emptyMap())

    override fun appendChange(
        actor: CommunicationActor,
        accommodationId: String,
        action: String,
        channelId: String,
        occurredAt: Instant,
        changes: Map<String, Any?>,
    ) {
        if (actor.kind == CommunicationActorKind.OWNER || actor.kind == CommunicationActorKind.STAFF) {
            audit.record(
                CommunicationAuditEvent(
                    accommodationId,
                    action,
                    actor.kind.name,
                    actor.id,
                    "channel",
                    channelId,
                    occurredAt,
                    changes = changes,
                ),
            )
        }
        if (actor.kind != CommunicationActorKind.STAFF) return
        try {
            activities.execute(AppendStaffActivityCommand(accommodationId, actor.id, action, "CHANNEL", channelId, occurredAt))
        } catch (_: StaffContextException) {
            throw CommunicationFailure(
                "COMMUNICATION_ACTIVITY_UNAVAILABLE",
                CommunicationFailureKind.UNAVAILABLE,
                "Could not record channel activity",
            )
        }
    }
}
