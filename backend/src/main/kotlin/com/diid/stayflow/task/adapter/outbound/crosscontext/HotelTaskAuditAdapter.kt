package com.diid.stayflow.task.adapter.outbound.crosscontext

import com.diid.stayflow.audit.application.command.AuditLinkCommand
import com.diid.stayflow.audit.application.command.RecordAuditEventCommand
import com.diid.stayflow.audit.application.port.inbound.RecordAuditEventUseCase
import com.diid.stayflow.property.application.port.inbound.ReadScopedRoomContextUseCase
import com.diid.stayflow.staff.application.port.inbound.ReadStaffIdentityContextUseCase
import com.diid.stayflow.staff.application.query.ReadStaffIdentityContextQuery
import com.diid.stayflow.task.application.port.outbound.TaskAudit
import com.diid.stayflow.task.application.port.outbound.TaskAuditEvent

class HotelTaskAuditAdapter(
    private val audit: RecordAuditEventUseCase,
    private val bookings: com.diid.stayflow.booking.application.port.inbound.ReadReservationBookingUseCase,
    private val rooms: ReadScopedRoomContextUseCase,
    private val staff: ReadStaffIdentityContextUseCase,
) : TaskAudit {
    override fun record(event: TaskAuditEvent) {
        val booking =
            event.links.firstOrNull { it.first == "reservation" }?.second?.let {
                bookings.execute(event.accommodationId, it)
            }

        fun label(
            type: String,
            id: String,
        ): String? =
            when (type) {
                "room" -> {
                    rooms.execute(event.accommodationId, id)?.takeIf { it.accommodationId == event.accommodationId }?.code
                }

                "staff" -> {
                    staff
                        .execute(ReadStaffIdentityContextQuery(event.accommodationId, staffId = id))
                        ?.takeIf { it.accommodationId == event.accommodationId }
                        ?.name
                }

                else -> {
                    null
                }
            }
        val changes =
            event.changes.mapValues { (field, value) ->
                val type =
                    when (field) {
                        "ownerStaffId" -> "staff"
                        "roomId" -> "room"
                        else -> null
                    }
                if (type == null || value !is Map<*, *>) {
                    value
                } else {
                    val labels =
                        listOf("before", "after")
                            .mapNotNull { side ->
                                (value[side] as? String)?.let { id -> label(type, id)?.let { "${side}Label" to it } }
                            }.toMap()
                    value + labels
                }
            }
        val links =
            event.links.distinct().map { AuditLinkCommand(it.first, it.second, label(it.first, it.second)) } +
                listOfNotNull(booking?.let { AuditLinkCommand("booking", it.id, it.code) })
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
                details =
                    event.details +
                        listOfNotNull(
                            (event.details["ownerStaffId"] as? String)?.let { id ->
                                label("staff", id)?.let { "ownerStaffName" to it }
                            },
                        ).toMap(),
                links = links,
                deduplicationKey = event.deduplicationKey,
            ),
        )
    }
}
