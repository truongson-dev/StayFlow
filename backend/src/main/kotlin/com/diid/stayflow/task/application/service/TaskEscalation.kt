package com.diid.stayflow.task.application.service

import com.diid.stayflow.task.application.port.outbound.TaskProcessStep
import com.diid.stayflow.task.domain.model.Task
import com.diid.stayflow.task.domain.model.TaskRoutingReason
import com.diid.stayflow.task.domain.port.outbound.TaskRepository

/**
 * Puts a waiting task in reception's queue inside the caller's transaction: stored, logged, announced to the
 * dispatchers on duty and drawn on the process map. The deadline scanner and a task raised with nobody to offer it to
 * both end here, so reception hears about either the same way.
 */
class TaskEscalation(
    private val tasks: TaskRepository,
    private val history: TaskHistory,
    private val broadcast: TaskBroadcast,
    private val process: TaskProcessProgress,
) {
    /** [escalated] is the task already moved to `ESCALATED_TO_RECEPTION` by the domain. */
    fun escalate(
        escalated: Task,
        reason: TaskRoutingReason,
        thresholdMinutes: Int? = null,
    ): Task {
        val saved = tasks.save(escalated)
        history.append(
            saved,
            null,
            "escalated",
            mapOf("reason" to reason.code),
            routingReason = reason,
            routingThresholdMinutes = thresholdMinutes,
        )
        broadcast.escalated(saved)
        process.record(saved, TaskProcessStep.ESCALATED, null)
        return saved
    }
}
