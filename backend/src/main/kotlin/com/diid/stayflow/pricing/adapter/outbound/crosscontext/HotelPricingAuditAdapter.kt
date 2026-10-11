package com.diid.stayflow.pricing.adapter.outbound.crosscontext

import com.diid.stayflow.audit.application.command.AuditLinkCommand
import com.diid.stayflow.audit.application.command.RecordAuditEventCommand
import com.diid.stayflow.audit.application.port.inbound.RecordAuditEventUseCase
import com.diid.stayflow.pricing.application.port.outbound.PricingAudit
import com.diid.stayflow.pricing.application.port.outbound.PricingAuditEvent
import com.diid.stayflow.property.application.port.inbound.ReadRoomTypeFactsUseCase

class HotelPricingAuditAdapter(
    private val audit: RecordAuditEventUseCase,
    private val roomTypes: ReadRoomTypeFactsUseCase,
) : PricingAudit {
    override fun record(event: PricingAuditEvent) {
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
        val roomTypeIds =
            event.links
                .filterKeys { it == "room_type" }
                .values
                .toSet()
        val roomLabels =
            if (roomTypeIds.isEmpty()) {
                emptyMap()
            } else {
                roomTypes
                    .execute(event.accommodationId)
                    .filter { it.id in roomTypeIds }
                    .associate { it.id to "${it.code} · ${it.name}" }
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
                changes = changes,
                details =
                    event.details +
                        if (event.actionCode.startsWith("pricing.voucher.")) {
                            (snapshot["type"] as? String)?.let { mapOf("voucherType" to it) }.orEmpty()
                        } else {
                            emptyMap()
                        },
                links =
                    event.links.map { AuditLinkCommand(it.key, it.value, roomLabels[it.value].takeIf { _ -> it.key == "room_type" }) } +
                        listOfNotNull(targetLabel?.let { AuditLinkCommand(event.targetType, event.targetId, it) }),
                reason = event.reason,
                deduplicationKey = event.deduplicationKey,
            ),
        )
    }
}
