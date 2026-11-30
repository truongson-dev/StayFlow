package com.diid.stayflow.task.application.service

import com.diid.stayflow.task.application.command.CompleteTaskCommand
import com.diid.stayflow.task.application.port.inbound.CompleteTaskUseCase
import com.diid.stayflow.task.application.port.outbound.TaskChannels
import com.diid.stayflow.task.application.port.outbound.TaskHousekeepingConfiguration
import com.diid.stayflow.task.application.port.outbound.TaskOrders
import com.diid.stayflow.task.application.port.outbound.TaskProcessStep
import com.diid.stayflow.task.application.port.outbound.TaskRooms
import com.diid.stayflow.task.application.port.outbound.TaskStayHousekeeping
import com.diid.stayflow.task.application.port.outbound.TaskUnitOfWork
import com.diid.stayflow.task.domain.exception.conflict
import com.diid.stayflow.task.domain.exception.forbidden
import com.diid.stayflow.task.domain.exception.invalid
import com.diid.stayflow.task.domain.exception.missing
import com.diid.stayflow.task.domain.model.Task
import com.diid.stayflow.task.domain.port.outbound.TaskRepository
import java.time.Clock

class CompleteTaskService(
    private val work: TaskUnitOfWork,
    private val access: TaskAccess,
    private val tasks: TaskRepository,
    private val history: TaskHistory,
    private val broadcast: TaskBroadcast,
    private val clock: Clock,
    private val channels: TaskChannels,
    private val process: TaskProcessProgress,
    private val orders: TaskOrders,
    private val rooms: TaskRooms,
    private val housekeeping: TaskHousekeepingConfiguration,
    private val issuer: RoomTaskIssuer,
    private val stays: TaskStayHousekeeping,
) : CompleteTaskUseCase {
    override fun execute(command: CompleteTaskCommand) =
        taskOperation {
            work.execute {
                var actor = access.actor(command.accommodationId)
                access.requirePermission(actor, command.accommodationId, "task.task.complete")
                access.requireStaff(actor)
                val note = Task.completionNote(command.note)
                val snapshot = tasks.find(command.accommodationId, command.taskId) ?: missing()
                if (snapshot.stayoverHousekeeping && !snapshot.terminal) {
                    stays.requireWorkAllowed(
                        snapshot.accommodationId,
                        requireNotNull(snapshot.reservationId),
                        requireNotNull(snapshot.roomId),
                    )
                }
                if (snapshot.roomCleaning) snapshot.roomId?.let { rooms.lock(snapshot.accommodationId, it) }
                val task = tasks.find(command.accommodationId, command.taskId, true) ?: missing()
                actor = access.actor(command.accommodationId)
                access.requireStaff(actor)
                access.requirePermission(actor, command.accommodationId, "task.task.complete")
                if (task.postCleanInspection && !access.eligible(task, actor.id)) forbidden()
                if (command.inspectionPassed != null && !task.postCleanInspection) invalid("Inspection outcome requires an inspection task")
                if (command.inspectionPassed == false && task.terminal) {
                    val previous = issuer.existingRework(task)
                    if (task.ownerStaffId != actor.id || previous == null || previous.content != Task.reworkContent(note)) {
                        conflict("Inspection changed; reload before retrying", "TASK_STALE_VERSION")
                    }
                    return@execute task.result(access.claimFacts(actor, command.accommodationId))
                }
                if (command.inspectionPassed == false) {
                    val rejected = tasks.save(task.rejectInspection(actor.id, clock.instant()))
                    val rework = issuer.rework(rejected, note)
                    broadcast.cancel(rejected)
                    history.append(
                        rejected,
                        actor,
                        "inspection_rejected",
                        mapOf("reworkTaskId" to rework.id) + note?.let { mapOf("reason" to it) }.orEmpty(),
                        previous = task,
                    )
                    process.record(rejected, TaskProcessStep.WITHDRAWN, actor.id)
                    return@execute rejected.result(access.claimFacts(actor, command.accommodationId))
                }
                val saved = tasks.save(task.complete(actor.id, clock.instant()))
                if (saved.guestCreated) orders.delivered(saved, actor.id, command.cashCollected)
                if (!saved.postCleanInspection && (saved.roomCleaning || saved.stayoverHousekeeping) &&
                    (saved.cleaningRework || housekeeping.read(saved.accommodationId).inspectionRequired)
                ) {
                    val inspection = issuer.inspection(saved)
                    history.append(saved, actor, "inspection_requested", mapOf("inspectionTaskId" to inspection.id))
                } else if (saved.roomCleaning) {
                    saved.roomId?.let { rooms.cleaned(saved.accommodationId, it, saved.roomStatusGeneration) }
                }
                broadcast.completed(saved, actor.id)
                if (saved.guestCreated) channels.archive(saved.accommodationId, saved.id)
                history.append(saved, actor, "complete", note?.let { mapOf("note" to it) }.orEmpty(), previous = task)
                process.record(saved, TaskProcessStep.COMPLETED, actor.id)
                saved.result(access.claimFacts(actor, command.accommodationId))
            }
        }
}
