package com.diid.stayflow.task.application.service

import com.diid.stayflow.task.application.command.ChangeTaskDeferralCommand
import com.diid.stayflow.task.application.port.inbound.ChangeTaskDeferralUseCase
import com.diid.stayflow.task.application.port.outbound.TaskUnitOfWork
import com.diid.stayflow.task.domain.exception.conflict
import com.diid.stayflow.task.domain.exception.forbidden
import com.diid.stayflow.task.domain.exception.invalid
import com.diid.stayflow.task.domain.exception.missing
import com.diid.stayflow.task.domain.model.Task
import com.diid.stayflow.task.domain.port.outbound.TaskRepository
import java.time.Clock

/** Only the eligible holder or a dispatcher can defer or resume stayover cleaning; authorization is re-read under the task lock. */
class ChangeTaskDeferralService(
    private val work: TaskUnitOfWork,
    private val access: TaskAccess,
    private val tasks: TaskRepository,
    private val deferrals: TaskDeferrals,
    private val clock: Clock,
) : ChangeTaskDeferralUseCase {
    override fun execute(command: ChangeTaskDeferralCommand) =
        taskOperation {
            work.execute {
                access.requireStaff(access.actor(command.accommodationId))
                val task = tasks.find(command.accommodationId, command.taskId, true) ?: missing()
                val actor = access.actor(command.accommodationId)
                access.requireStaff(actor)
                if (task.ownerStaffId == actor.id) {
                    access.requirePermission(actor, command.accommodationId, "task.task.complete")
                    if (!access.eligible(task, actor.id)) forbidden()
                } else {
                    access.dispatcher(actor, command.accommodationId)
                }
                if (!task.stayoverHousekeeping ||
                    task.terminal
                ) {
                    conflict("Only open stayover cleaning can be deferred", "TASK_NOT_DEFERRABLE")
                }
                if (task.updatedAt != command.expectedUpdatedAt) conflict("Task changed; reload before updating", "TASK_STALE_VERSION")
                val reason = Task.handoverReason(command.reason) ?: invalid("Reason is required", "TASK_REASON_REQUIRED")
                val now = clock.instant()
                if (command.until == null) {
                    deferrals.resume(task, actor, now, reason).result(access.claimFacts(actor, command.accommodationId))
                } else {
                    deferrals.defer(task, command.until, actor, reason, now).result(access.claimFacts(actor, command.accommodationId))
                }
            }
        }
}
