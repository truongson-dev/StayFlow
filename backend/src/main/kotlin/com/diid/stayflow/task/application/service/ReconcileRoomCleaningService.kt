package com.diid.stayflow.task.application.service

import com.diid.stayflow.task.application.command.ReconcileRoomCleaningCommand
import com.diid.stayflow.task.application.port.inbound.ReconcileRoomCleaningUseCase
import com.diid.stayflow.task.application.port.outbound.TaskProcessStep
import com.diid.stayflow.task.application.port.outbound.TaskUnitOfWork
import com.diid.stayflow.task.domain.exception.conflict
import com.diid.stayflow.task.domain.model.TaskActor
import com.diid.stayflow.task.domain.port.outbound.TaskRepository
import java.time.Clock

/** Property has authorized and locked the room; keep only work for its current operational status. */
class ReconcileRoomCleaningService(
    private val work: TaskUnitOfWork,
    private val tasks: TaskRepository,
    private val issuer: RoomTaskIssuer,
    private val history: TaskHistory,
    private val broadcast: TaskBroadcast,
    private val process: TaskProcessProgress,
    private val clock: Clock,
) : ReconcileRoomCleaningUseCase {
    override fun execute(command: ReconcileRoomCleaningCommand) {
        taskOperation {
            work.execute {
                val actor = TaskActor(command.actorType, command.actorId, command.accommodationId)
                val open = tasks.openCleaningForRoom(command.accommodationId, command.roomId)
                val inspectionRequired = open.any { it.postCleanInspection || it.cleaningRework }
                if (command.targetStatus == "READY" && inspectionRequired) {
                    conflict("Complete the pending room inspection before making it ready", "TASK_INSPECTION_REQUIRED")
                }
                open.forEach { task ->
                    // Taking a room out of service does not waive its pending quality check.
                    if (command.targetStatus == "MAINTENANCE" && (task.postCleanInspection || task.cleaningRework)) return@forEach
                    val saved = tasks.save(task.retract(clock.instant()))
                    broadcast.cancel(saved)
                    history.append(saved, actor, "withdraw", mapOf("reason" to command.reason, "trigger" to "room_status_changed"))
                    process.record(saved, TaskProcessStep.WITHDRAWN, actor.id)
                }
                if (command.targetStatus == "DIRTY") {
                    issuer.issue(
                        command.accommodationId,
                        command.roomId,
                        null,
                        "Dọn phòng theo trạng thái vận hành.",
                        if (inspectionRequired) "housekeeping_rework" else "room_status_changed",
                    )
                }
            }
        }
    }
}
