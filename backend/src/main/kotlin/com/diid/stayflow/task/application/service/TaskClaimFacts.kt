package com.diid.stayflow.task.application.service

import com.diid.stayflow.task.domain.model.Task
import com.diid.stayflow.task.domain.model.TaskActor
import com.diid.stayflow.task.domain.model.TaskStaffAccess
import com.diid.stayflow.task.domain.service.TaskAccessPolicy
import com.diid.stayflow.task.domain.service.TaskSlaPolicy
import java.time.Instant

/** Request-scoped facts: evaluating another row never reads authorization, shifts or configuration. */
class TaskClaimFacts(
    private val actor: TaskActor,
    private val scope: String,
    private val staffAccess: TaskStaffAccess?,
    private val onDuty: Boolean,
    private val claimAllowed: Boolean,
    private val now: Instant,
    private val sla: TaskSlaPolicy,
) {
    private val policy = TaskAccessPolicy()
    val monitor = policy.canMonitor(actor, staffAccess?.roles.orEmpty())
    val categories = policy.eligibleCategories(staffAccess)

    fun requireClaimAccess(task: Task) =
        policy.requirePermission(
            task.accommodationId == scope && policy.canClaimAccess(actor, task, staffAccess, onDuty, claimAllowed),
        )

    fun canClaim(task: Task): Boolean =
        task.accommodationId == scope && policy.canClaim(actor, task, staffAccess, onDuty, claimAllowed, now, sla)
}
