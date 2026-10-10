package com.diid.stayflow.task.application.service

import com.diid.stayflow.task.application.command.StayTasksWithdrawal
import com.diid.stayflow.task.application.command.WithdrawStayTasksCommand
import com.diid.stayflow.task.application.port.inbound.WithdrawStayTasksUseCase
import com.diid.stayflow.task.application.port.outbound.TaskChannels
import com.diid.stayflow.task.application.port.outbound.TaskOrders
import com.diid.stayflow.task.application.port.outbound.TaskProcessStep
import com.diid.stayflow.task.application.port.outbound.TaskUnitOfWork
import com.diid.stayflow.task.domain.model.TaskActor
import com.diid.stayflow.task.domain.model.TaskCaseKind
import com.diid.stayflow.task.domain.port.outbound.TaskRepository
import java.time.Clock

/**
 * The one closer of a stay's open work, for every way a stay ends: its checkout is finalized (OPERA and Mews close a
 * departed guest's open requests) or the desk reverses its check-in (OPERA Cloud Reverse Check In: nobody was in the
 * room). Nobody serves a guest who is not there, so each open guest request of the stay is withdrawn (its order, if
 * any, cancelled) and any other open task of the stay (its room inspection) is retracted: no reminder, escalation,
 * claim or completion follows. Each one's pushes stop and its notices resolve, its channel is archived and its history
 * reads `withdraw` with the [StayTasksWithdrawal] reason, by the reversing clerk or by nobody at checkout. A guest
 * request's BPMN case is aborted where its token waits (`WITHDRAWN` for the clerk, `STAY_ENDED` at checkout). Finished
 * tasks stay; the room's checkout cleaning has no stay and stays with housekeeping. Answers how many were withdrawn.
 */
class WithdrawStayTasksService(
    private val work: TaskUnitOfWork,
    private val tasks: TaskRepository,
    private val history: TaskHistory,
    private val broadcast: TaskBroadcast,
    private val clock: Clock,
    private val channels: TaskChannels,
    private val process: TaskProcessProgress,
    private val orders: TaskOrders,
) : WithdrawStayTasksUseCase {
    override fun execute(command: WithdrawStayTasksCommand) =
        taskOperation {
            work.execute {
                val actor = command.actorId?.let { TaskActor(requireNotNull(command.actorType), it, command.accommodationId) }
                val now = clock.instant()
                tasks
                    .openForStay(command.accommodationId, command.reservationId)
                    .onEach { task ->
                        val saved =
                            if (task.guestCreated) {
                                tasks.save(task.withdraw(now)).also(orders::cancelled)
                            } else {
                                tasks.save(task.retract(now))
                            }
                        broadcast.cancel(saved)
                        channels.archive(saved.accommodationId, saved.id)
                        history.append(saved, actor, "withdraw", mapOf("reason" to command.reason.code))
                        if (saved.guestCreated) {
                            process.record(saved, step(command.reason), command.actorId)
                        } else if (saved.processLink?.kind == TaskCaseKind.OWN_WORK) {
                            process.record(saved, TaskProcessStep.WITHDRAWN, command.actorId)
                        }
                    }.size
            }
        }

    private fun step(reason: StayTasksWithdrawal) =
        when (reason) {
            StayTasksWithdrawal.STAY_ENDED -> TaskProcessStep.STAY_ENDED
            StayTasksWithdrawal.CHECK_IN_REVERSED -> TaskProcessStep.WITHDRAWN
        }
}
