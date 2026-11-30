package com.diid.stayflow.task.domain.service

import com.diid.stayflow.task.domain.model.Task
import com.diid.stayflow.task.domain.model.TaskStatus
import java.time.Instant

/** Q23/Q24: checkout inspection is housekeeping work reception may also take, including after escalation. */
object TaskWorkPolicy {
    /** Ordered by offer priority; every listed role may work the task regardless of the preferred pool's presence. */
    fun roles(task: Task): List<String> =
        if (task.origin ==
            Task.CHECKOUT_INSPECTION_ORIGIN
        ) {
            listOf(task.requiredRole, TaskAccessPolicy.RECEPTION_ROLE)
        } else {
            listOf(task.requiredRole)
        }

    fun canClaim(
        task: Task,
        staffRoles: Set<String>,
        now: Instant,
        sla: TaskSlaPolicy,
    ): Boolean {
        if (task.ownerStaffId != null || task.deferral != null || task.terminal) return false
        if (TaskAccessPolicy.RECEPTION_ROLE in roles(task) && TaskAccessPolicy.RECEPTION_ROLE in staffRoles) {
            return task.status == TaskStatus.BROADCASTED || task.status == TaskStatus.ESCALATED_TO_RECEPTION
        }
        return task.status == TaskStatus.BROADCASTED && !sla.escalationDue(task.waitingSlaAnchor, now)
    }
}
