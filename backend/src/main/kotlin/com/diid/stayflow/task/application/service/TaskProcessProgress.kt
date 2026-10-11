package com.diid.stayflow.task.application.service

import com.diid.stayflow.task.application.port.outbound.TaskProcessCapture
import com.diid.stayflow.task.application.port.outbound.TaskProcessStep
import com.diid.stayflow.task.domain.model.Task
import java.time.Instant

/**
 * Tasks record into their server-owned case: guest requests, checkout inspections and internal/cleaning work.
 * Legacy tasks without a process link remain operable without fabricating historical execution events.
 */
class TaskProcessProgress(
    private val capture: TaskProcessCapture,
) {
    fun record(
        task: Task,
        step: TaskProcessStep,
        actorId: String?,
        staffId: String? = null,
        previousStaffId: String? = null,
        at: Instant = task.updatedAt,
    ) {
        capture.record(task, task.processLink ?: return, step, actorId, staffId, previousStaffId, at)
    }
}
