package com.diid.stayflow.task.application.service

import com.diid.stayflow.task.application.command.CancelCheckoutInspectionsCommand
import com.diid.stayflow.task.application.port.inbound.CancelCheckoutInspectionsUseCase
import com.diid.stayflow.task.application.port.outbound.TaskChannels
import com.diid.stayflow.task.application.port.outbound.TaskProcessStep
import com.diid.stayflow.task.application.port.outbound.TaskUnitOfWork
import com.diid.stayflow.task.domain.model.TaskActor
import com.diid.stayflow.task.domain.model.TaskCaseKind
import com.diid.stayflow.task.domain.port.outbound.TaskRepository
import java.time.Clock

/**
 * B73 cancelled checkout, like OPERA and Mews undoing a started check-out: the room inspection of each stay that is not
 * done yet is cancelled by reception (its pushes withdrawn, its channel archived, history `withdraw`); a completed
 * inspection stays. A later checkout of the stay raises a new inspection.
 */
class CancelCheckoutInspectionsService(
    private val work: TaskUnitOfWork,
    private val tasks: TaskRepository,
    private val history: TaskHistory,
    private val broadcast: TaskBroadcast,
    private val clock: Clock,
    private val channels: TaskChannels,
    private val process: TaskProcessProgress,
) : CancelCheckoutInspectionsUseCase {
    override fun execute(command: CancelCheckoutInspectionsCommand) =
        taskOperation {
            work.execute {
                val actor = TaskActor(command.actorType, command.actorId, command.accommodationId)
                val origin = CreateCheckoutInspectionTaskService.ORIGIN
                command.reservationIds.sorted().count { reservationId ->
                    tasks.lockOrigin(command.accommodationId, reservationId, origin)
                    val task = tasks.latestForOrigin(command.accommodationId, reservationId, origin)
                    if (task == null || task.terminal) return@count false
                    val saved = tasks.save(task.retract(clock.instant()))
                    if (saved.processLink?.kind == TaskCaseKind.OWN_WORK) {
                        process.record(saved, TaskProcessStep.WITHDRAWN, actor.id)
                    }
                    broadcast.cancel(saved)
                    channels.archive(saved.accommodationId, saved.id)
                    history.append(saved, actor, "withdraw", mapOf("reason" to "checkout_cancelled"))
                    true
                }
            }
        }
}
