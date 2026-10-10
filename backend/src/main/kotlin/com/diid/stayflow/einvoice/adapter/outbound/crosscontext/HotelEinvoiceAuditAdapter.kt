package com.diid.stayflow.einvoice.adapter.outbound.crosscontext

import com.diid.stayflow.audit.application.command.AuditLinkCommand
import com.diid.stayflow.audit.application.command.RecordAuditEventCommand
import com.diid.stayflow.audit.application.port.inbound.RecordAuditEventUseCase
import com.diid.stayflow.booking.application.port.inbound.BookingAuditLinksUseCase
import com.diid.stayflow.einvoice.application.port.outbound.EinvoiceAudit
import com.diid.stayflow.einvoice.application.port.outbound.EinvoiceAuditEvent

class HotelEinvoiceAuditAdapter(
    private val audit: RecordAuditEventUseCase,
    private val bookings: BookingAuditLinksUseCase,
) : EinvoiceAudit {
    override fun record(event: EinvoiceAuditEvent) {
        val changes =
            (event.before.keys + event.after.keys)
                .filter { event.before[it] != event.after[it] }
                .associateWith { mapOf("before" to event.before[it], "after" to event.after[it]) }
        val booking = event.links["booking"]?.let { bookings.execute(event.accommodationId, it) }
        val links =
            event.links.map { (type, id) ->
                AuditLinkCommand(type, id, if (type == "booking") booking?.bookingCode else null)
            } + booking?.rooms.orEmpty().map { AuditLinkCommand("room", it.roomId, it.roomCode) }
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
                details = event.details + if (booking != null) mapOf("scope" to "BOOKING") else emptyMap(),
                links = links,
                reason = event.reason,
                deduplicationKey = event.deduplicationKey,
            ),
        )
    }
}
