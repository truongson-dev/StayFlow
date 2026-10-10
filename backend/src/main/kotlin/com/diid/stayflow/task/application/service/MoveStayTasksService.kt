package com.diid.stayflow.task.application.service

import com.diid.stayflow.task.application.command.MoveStayTasksCommand
import com.diid.stayflow.task.application.port.inbound.MoveStayTasksUseCase
import com.diid.stayflow.task.application.port.outbound.TaskChannels
import com.diid.stayflow.task.application.port.outbound.TaskProcessStep
import com.diid.stayflow.task.application.port.outbound.TaskUnitOfWork
import com.diid.stayflow.task.domain.port.outbound.TaskRepository
import java.time.Clock

/**
 * B39 room move, like OPERA's (a guest's open requests and traces follow the room move): every task of the stay still
 * open on the old room (guest requests, the tasks of service orders) moves to the new room with its status and holder.
 * The old room's own work (maintenance, the cleaning booking raises for the move) has no stay and stays put. Each moved
 * task's notices name the new room from now on (REQ-07), so a housekeeper never walks to the room the guest left.
 * Scheduled daily cleaning is room-bound: cancel it instead; the new room starts its own service calendar.
 */
class MoveStayTasksService(
    private val work: TaskUnitOfWork,
    private val tasks: TaskRepository,
    private val history: TaskHistory,
    private val broadcast: TaskBroadcast,
    private val clock: Clock,
    private val channels: TaskChannels,
    private val process: TaskProcessProgress,
) : MoveStayTasksUseCase {
    override fun execute(command: MoveStayTasksCommand) =
        taskOperation {
            work.execute {
                val now = clock.instant()
                tasks
                    .openForStay(command.accommodationId, command.reservationId, command.fromRoomId)
                    .onEach { task ->
                        if (task.stayoverHousekeeping || task.postCleanInspection) {
                            val closed = tasks.save(task.retract(now))
                            broadcast.cancel(closed)
                            channels.archive(closed.accommodationId, closed.id)
                            history.append(closed, null, "withdraw", mapOf("reason" to "room_moved", "toRoomId" to command.toRoomId))
                            process.record(closed, TaskProcessStep.WITHDRAWN, null)
                        } else {
                            val moved = tasks.save(task.relocate(command.toRoomId, now))
                            history.append(
                                moved,
                                null,
                                "room_moved",
                                mapOf(
                                    "fromRoomId" to command.fromRoomId,
                                    "toRoomId" to command.toRoomId,
                                ),
                            )
                            broadcast.relocated(moved)
                        }
                    }.size
            }
        }
}
