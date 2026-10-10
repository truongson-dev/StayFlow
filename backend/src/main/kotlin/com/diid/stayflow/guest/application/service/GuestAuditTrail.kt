package com.diid.stayflow.guest.application.service

import com.diid.stayflow.guest.application.port.outbound.GuestAudit
import com.diid.stayflow.guest.application.port.outbound.GuestAuditEvent
import com.diid.stayflow.guest.application.port.outbound.GuestCurrentActor
import java.time.Instant

/** Records only identifiers, lifecycle and changed field names, never guest personal values. */
class GuestAuditTrail(
    private val audit: GuestAudit,
    private val actors: GuestCurrentActor,
) {
    fun record(
        accommodationId: String,
        action: String,
        targetType: String,
        targetId: String,
        at: Instant,
        details: Map<String, Any?> = emptyMap(),
        actorType: String? = null,
        actorId: String? = null,
        links: List<Pair<String, String>> = emptyList(),
        reason: String? = null,
    ) {
        val actor = if (actorType == null) actors.current() else null
        audit.record(
            GuestAuditEvent(
                accommodationId,
                "guest.$action",
                actorType ?: requireNotNull(actor).type,
                actorId ?: actor?.id,
                targetType,
                targetId,
                at,
                details = details,
                links = links,
                reason = reason,
            ),
        )
    }
}
