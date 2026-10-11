package com.diid.stayflow.inventory.adapter.outbound.crosscontext

import com.diid.stayflow.audit.application.command.AuditLinkCommand
import com.diid.stayflow.audit.application.command.RecordAuditEventCommand
import com.diid.stayflow.audit.application.port.inbound.RecordAuditEventUseCase
import com.diid.stayflow.authentication.application.port.inbound.ReadActorContextUseCase
import com.diid.stayflow.authentication.application.query.ReadActorContextQuery
import com.diid.stayflow.booking.application.port.inbound.BookingAuditLinksUseCase
import com.diid.stayflow.inventory.application.port.outbound.InventoryAudit
import com.diid.stayflow.inventory.application.port.outbound.InventoryAuditEvent
import com.diid.stayflow.inventory.application.port.outbound.InventoryGuestStays

class HotelInventoryAuditAdapter(
    private val audit: RecordAuditEventUseCase,
    private val stays: InventoryGuestStays,
    private val bookings: BookingAuditLinksUseCase,
    private val actors: ReadActorContextUseCase,
    private val itemLabels: InventoryAuditItemLabels,
) : InventoryAudit {
    override fun record(event: InventoryAuditEvent) {
        val snapshot = event.before + event.after
        val targetLabel =
            listOfNotNull(snapshot["code"] as? String, snapshot["name"] as? String)
                .distinct()
                .joinToString(" · ")
                .ifBlank { snapshot["businessDate"] as? String }
        val itemIds =
            listOf(event.before, event.after)
                .flatMap { snapshot ->
                    listOf("items", "lines").flatMap { key ->
                        (snapshot[key] as? List<*>)?.mapNotNull { (it as? Map<*, *>)?.get("itemId") as? String }.orEmpty()
                    }
                }.toSet()
        val labels = itemLabels.find(event.accommodationId, snapshot["store"] == "INTERNAL", itemIds)

        fun enrich(value: Any?): Any? =
            if (value is List<*>) {
                value.map { row ->
                    val fields = row as? Map<*, *>
                    val label = labels[fields?.get("itemId")]
                    if (fields != null && label != null) fields + mapOf("itemCode" to label.first, "itemName" to label.second) else row
                }
            } else {
                value
            }
        val changes =
            (event.before.keys + event.after.keys)
                .filter { event.before[it] != event.after[it] }
                .associateWith { mapOf("before" to enrich(event.before[it]), "after" to enrich(event.after[it])) }
        val links = event.links.toMutableMap()
        event.links["reservation"]?.let { stayId ->
            stays.find(event.accommodationId, stayId)?.roomId?.let { links["room"] = it }
        }
        val booking = links["booking"]?.let { bookings.execute(event.accommodationId, it) }
        val collectorName =
            (event.details["collectedBy"] as? String)?.let {
                actors.execute(ReadActorContextQuery("STAFF", it, event.accommodationId))?.name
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
                details = event.details + (collectorName?.let { mapOf("collectedByName" to it) } ?: emptyMap()),
                links =
                    links.map { (type, id) ->
                        val label =
                            when (type) {
                                "booking" -> booking?.bookingCode
                                "room" -> booking?.rooms?.firstOrNull { it.roomId == id }?.roomCode
                                else -> null
                            }
                        AuditLinkCommand(type, id, label)
                    } + listOfNotNull(targetLabel?.let { AuditLinkCommand(event.targetType, event.targetId, it) }),
                reason = event.reason,
                deduplicationKey = event.deduplicationKey,
            ),
        )
    }
}
