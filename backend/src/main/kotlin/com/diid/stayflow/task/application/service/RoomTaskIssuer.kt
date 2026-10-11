package com.diid.stayflow.task.application.service

import com.diid.stayflow.task.application.port.outbound.TaskProcessStep
import com.diid.stayflow.task.application.port.outbound.TaskSlaConfiguration
import com.diid.stayflow.task.domain.model.Task
import com.diid.stayflow.task.domain.model.TaskCategory
import com.diid.stayflow.task.domain.model.TaskProcessLink
import com.diid.stayflow.task.domain.model.TaskRoutingReason
import com.diid.stayflow.task.domain.port.outbound.TaskRepository
import java.time.Clock
import java.util.UUID

/** System-created checkout work (cleaning, inspection): no actor, caller's unit of work, broadcast to the housekeeping pool. */
class RoomTaskIssuer(
    private val access: TaskAccess,
    private val tasks: TaskRepository,
    private val history: TaskHistory,
    private val broadcast: TaskBroadcast,
    private val clock: Clock,
    private val configuration: TaskSlaConfiguration,
    private val process: TaskProcessProgress,
    private val escalation: TaskEscalation,
) {
    /** Cleaning's task lock and the unique parent constraint prevent duplicate inspection work. */
    fun inspection(cleaning: Task): Task {
        val task = tasks.save(Task.inspectAfter(cleaning, UUID.randomUUID().toString(), clock.instant()))
        process.record(task, TaskProcessStep.SUBMITTED, cleaning.ownerStaffId)
        history.append(task, null, "created", mapOf("inspectionForTaskId" to cleaning.id))
        broadcast.available(task, configuration.read(task.accommodationId))
        return task
    }

    private fun reworkId(inspection: Task) =
        UUID
            .nameUUIDFromBytes(
                "housekeeping-rework:${inspection.accommodationId}:${inspection.id}".toByteArray(Charsets.UTF_8),
            ).toString()

    fun existingRework(inspection: Task) = tasks.find(inspection.accommodationId, reworkId(inspection))

    fun rework(
        inspection: Task,
        reason: String?,
    ): Task {
        val task = tasks.save(Task.recleanAfter(inspection, reworkId(inspection), reason, clock.instant()))
        history.append(
            task,
            null,
            "created",
            mapOf("reworkForInspectionId" to inspection.id) + reason?.let { mapOf("reason" to it) }.orEmpty(),
        )
        process.record(task, TaskProcessStep.SUBMITTED, inspection.ownerStaffId)
        broadcast.available(task, configuration.read(task.accommodationId))
        return task
    }

    /**
     * The cleaning a stay end leaves ([CreateCheckoutTaskService]): one per dirty spell of the room, its status
     * generation. The desk checkout and the PMS dirty report of the same stay end, in either order or repeated, name
     * the same spell and so get the same task; a later stay's end comes after the room was readied, a new spell.
     */
    fun checkoutCleaning(
        accommodationId: String,
        roomId: String,
        content: String,
    ): Task {
        val generation = access.requireCheckoutRoom(accommodationId, roomId).statusGeneration
        val id =
            UUID
                .nameUUIDFromBytes("checkout-cleaning:$accommodationId:$roomId:$generation".toByteArray(Charsets.UTF_8))
                .toString()
        return tasks.find(accommodationId, id) ?: issue(accommodationId, roomId, null, content, "checkout_finalized", taskId = id)
    }

    fun issue(
        accommodationId: String,
        roomId: String,
        reservationId: String?,
        content: String,
        origin: String,
        processLink: TaskProcessLink? = null,
        taskId: String = UUID.randomUUID().toString(),
    ): Task {
        val task = open(accommodationId, roomId, reservationId, content, origin, processLink, taskId)
        broadcast.available(task, configuration.read(task.accommodationId))
        return task
    }

    /**
     * Pre-checkout inspection prefers eligible housekeeping on duty, then reception. With neither pool available,
     * the existing immediate NO_STAFF_ON_DUTY escalation remains unchanged.
     */
    fun checkoutInspection(
        accommodationId: String,
        roomId: String,
        reservationId: String?,
        content: String,
        origin: String,
        processLink: TaskProcessLink?,
    ): Task {
        val task = open(accommodationId, roomId, reservationId, content, origin, processLink)
        if (access.offerPool(task).isNotEmpty()) {
            broadcast.available(task, configuration.read(task.accommodationId))
            return task
        }
        return escalation.escalate(task.escalateUnstaffed(clock.instant()), TaskRoutingReason.NO_STAFF_ON_DUTY)
    }

    private fun open(
        accommodationId: String,
        roomId: String,
        reservationId: String?,
        content: String,
        origin: String,
        processLink: TaskProcessLink?,
        taskId: String = UUID.randomUUID().toString(),
    ): Task {
        val room = access.requireCheckoutRoom(accommodationId, roomId)
        val task =
            tasks.save(
                Task.create(
                    taskId,
                    accommodationId,
                    roomId,
                    reservationId,
                    TaskCategory.HOUSE_KEEPING,
                    content.trim(),
                    null,
                    origin,
                    clock.instant(),
                    processLink ?: TaskProcessLink.staffTask(taskId),
                    if (origin in
                        setOf("checkout_finalized", "room_status_changed", "housekeeping_rework")
                    ) {
                        room.statusGeneration
                    } else {
                        null
                    },
                ),
            )
        if (processLink == null) process.record(task, TaskProcessStep.SUBMITTED, null)
        history.append(task, null, "created")
        return task
    }
}
