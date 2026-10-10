package com.diid.stayflow.booking.adapter.outbound.crosscontext

import com.diid.stayflow.audit.application.command.AuditLinkCommand
import com.diid.stayflow.audit.application.command.RecordAuditEventCommand
import com.diid.stayflow.audit.application.port.inbound.RecordAuditEventUseCase
import com.diid.stayflow.booking.application.port.outbound.BookingAudit
import com.diid.stayflow.booking.application.port.outbound.BookingAuditEvent

class HotelBookingAuditAdapter(
    private val audit: RecordAuditEventUseCase,
    private val catalog: com.diid.stayflow.booking.application.port.outbound.BookingRoomCatalog,
) : BookingAudit {
    override fun record(event: BookingAuditEvent) {
        val rooms =
            if (event.links.any { it.first == "room" }) {
                catalog
                    .rooms(
                        event.accommodationId,
                        event.links
                            .filter { it.first == "room" }
                            .map { it.second }
                            .toSet(),
                    ).associate {
                        it.roomId to
                            it.roomCode
                    }
            } else {
                emptyMap()
            }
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
                links =
                    event.links.distinct().map {
                        AuditLinkCommand(
                            it.first,
                            it.second,
                            if (it.first ==
                                "room"
                            ) {
                                rooms[it.second]
                            } else {
                                null
                            },
                        )
                    } +
                        listOfNotNull(
                            (event.details["bookingCode"] as? String)?.takeIf { event.targetType == "booking" }?.let {
                                AuditLinkCommand("booking", event.targetId, it)
                            },
                        ),
                deduplicationKey = event.deduplicationKey,
            ),
        )
    }
}
