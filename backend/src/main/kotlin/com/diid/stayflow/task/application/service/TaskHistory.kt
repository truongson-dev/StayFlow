package com.diid.stayflow.task.application.service

import com.diid.stayflow.task.domain.model.Task
import com.diid.stayflow.task.domain.model.TaskActivity
import com.diid.stayflow.task.domain.model.TaskActor
import com.diid.stayflow.task.domain.model.TaskRoutingReason
import com.diid.stayflow.task.domain.port.outbound.TaskActivityRepository
import java.util.UUID

class TaskHistory(
    private val activities: TaskActivityRepository,
    private val audit: com.diid.stayflow.task.application.port.outbound.TaskAudit,
) {
    fun append(
        task: Task,
        actor: TaskActor?,
        action: String,
        details: Map<String, String> = emptyMap(),
        previous: Task? = null,
        routingReason: TaskRoutingReason? = null,
        routingThresholdMinutes: Int? = null,
    ) {
        val eventId = UUID.randomUUID().toString()
        activities.append(
            TaskActivity(
                eventId,
                task.accommodationId,
                task.id,
                actor?.takeIf { it.type == "STAFF" }?.id,
                actor
                    ?.takeIf {
                        it.type ==
                            "GUEST"
                    }?.id,
                action,
                details,
                task.updatedAt,
                routingReason,
                routingThresholdMinutes,
            ),
        )
        recordAudit(task, actor, action, details, "task-history:$eventId", previous)
    }

    fun recordAudit(
        task: Task,
        actor: TaskActor?,
        action: String,
        details: Map<String, String> = emptyMap(),
        deduplicationKey: String? = null,
        previous: Task? = null,
    ) {
        audit.record(
            com.diid.stayflow.task.application.port.outbound.TaskAuditEvent(
                task.accommodationId,
                "task.$action",
                actor?.type ?: "SYSTEM",
                actor?.id,
                "task",
                task.id,
                task.updatedAt,
                changes =
                    previous
                        ?.let { before ->
                            buildMap {
                                if (before.status !=
                                    task.status
                                ) {
                                    put("status", mapOf("before" to before.status.name, "after" to task.status.name))
                                }
                                if (before.ownerStaffId !=
                                    task.ownerStaffId
                                ) {
                                    put("ownerStaffId", mapOf("before" to before.ownerStaffId, "after" to task.ownerStaffId))
                                }
                                if (before.roomId != task.roomId) put("roomId", mapOf("before" to before.roomId, "after" to task.roomId))
                                if (before.deferral?.until !=
                                    task.deferral?.until
                                ) {
                                    put(
                                        "deferredUntil",
                                        mapOf(
                                            "before" to before.deferral?.until?.toString(),
                                            "after" to task.deferral?.until?.toString(),
                                        ),
                                    )
                                }
                                if (before.content != task.content) put("content", mapOf("changed" to true))
                            }
                        }.orEmpty(),
                details =
                    details.filterKeys {
                        it in
                            setOf(
                                "reason",
                                "trigger",
                                "until",
                                "fromStaffId",
                                "toStaffId",
                                "fromRoomId",
                                "toRoomId",
                                "inspectionTaskId",
                                "reworkTaskId",
                                "inspectionForTaskId",
                                "reworkForInspectionId",
                                "removedAttachmentIds",
                                "addedAttachmentIds",
                            )
                    } +
                        mapOf(
                            "status" to task.status.name,
                            "category" to task.category.name,
                            "origin" to task.origin,
                            "ownerStaffId" to task.ownerStaffId,
                        ),
                links = listOfNotNull(task.roomId?.let { "room" to it }, task.reservationId?.let { "reservation" to it }),
                deduplicationKey = deduplicationKey,
            ),
        )
    }
}
